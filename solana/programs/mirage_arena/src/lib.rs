#![allow(unexpected_cfgs)]
use anchor_lang::prelude::*;
use ephemeral_rollups_sdk::{
    anchor::{commit, delegate, ephemeral},
    cpi::DelegateConfig,
    ephem::MagicIntentBundleBuilder,
};
use mpl_core::instructions::CreateV2CpiBuilder;
use session_keys::SessionTokenV2;
mod extras;
pub use extras::*;
mod rules;
pub use rules::*;

declare_id!("6knQKvwJRaijHe7P8PTa9pwSVyzVphtgk7Gmzx1KFEPa");
pub const REGION: Pubkey = pubkey!("MAS1Dt9qreoRMQ14YQuhg8UTZMMzDdKhmkZMECCzk57");
pub const PREFIX: &[u8] = b"arena-v1";
pub const PRIZE: &[u8] = b"prize-v1";

pub fn check_magic(info: &AccountInfo) -> Result<()> {
    require!(
        info.key() == MagicProgram::id() && info.executable,
        Fault::WrongLayer
    );
    Ok(())
}

pub fn session_token_address(authority: Pubkey, signer: Pubkey) -> Pubkey {
    Pubkey::find_program_address(
        &[
            SessionTokenV2::SEED_PREFIX.as_bytes(),
            crate::ID.as_ref(),
            signer.as_ref(),
            authority.as_ref(),
        ],
        &session_keys::ID,
    )
    .0
}

#[ephemeral]
#[program]
pub mod mirage_arena {
    use super::*;

    pub fn create(ctx: Context<Create>, id: [u8; 16], mode: u8, capacity: u8) -> Result<()> {
        ctx.accounts.room.initialize(
            id,
            ctx.bumps.room,
            mode,
            capacity,
            ctx.accounts.host.key(),
            Clock::get()?.unix_timestamp,
        )
    }

    pub fn prepare_seat(ctx: Context<PrepareSeat>) -> Result<()> {
        let token = &ctx.accounts.session_token;
        ctx.accounts.room.prepare_seat(
            ctx.accounts.signer.key(),
            token.key(),
            token,
            Clock::get()?.unix_timestamp,
        )
    }

    pub fn delegate(ctx: Context<DelegateRoom>) -> Result<()> {
        let info = &ctx.accounts.room;
        require_keys_eq!(*info.owner, crate::ID, Fault::Room);
        let mut room = Box::new(Room::try_deserialize(&mut &info.try_borrow_data()?[..])?);
        let (address, bump) = Pubkey::find_program_address(&[PREFIX, &room.id], &crate::ID);
        require!(info.key() == address && bump == room.bump, Fault::Room);
        require!(room.phase == 0, Fault::Phase);
        room.phase = 1;
        room.next()?;
        // Serialize before the CPI transfers ownership. A failed CPI rolls back
        // the lobby transition and only an undelegated final state can issue a prize.
        room.try_serialize(&mut &mut info.try_borrow_mut_data()?[..])?;
        ctx.accounts.delegate_room(
            &ctx.accounts.payer,
            &[PREFIX, room.id.as_ref()],
            DelegateConfig {
                validator: Some(REGION),
                ..Default::default()
            },
        )?;
        Ok(())
    }

    pub fn join(ctx: Context<Act>) -> Result<()> {
        let (who, now) = ctx.accounts.actor()?;
        ctx.accounts.room.join(who, now)
    }

    pub fn ready(ctx: Context<Act>) -> Result<()> {
        let (who, now) = ctx.accounts.actor()?;
        ctx.accounts.room.ready(who, now)
    }

    pub fn bind_session(ctx: Context<Act>, key: Pubkey, expires: i64) -> Result<()> {
        let (who, now) = ctx.accounts.actor()?;
        ctx.accounts.room.bind(who, key, expires, now)
    }

    pub fn revoke_session(ctx: Context<Act>) -> Result<()> {
        let (who, _) = ctx.accounts.actor()?;
        ctx.accounts.room.revoke(who)
    }

    pub fn start(ctx: Context<Act>) -> Result<()> {
        let (_, now) = ctx.accounts.actor()?;
        let room = &mut ctx.accounts.room;
        room.start(now)?;
        if room.mode == 2 {
            let feed = ctx.remaining_accounts.first().ok_or(Fault::Feed)?;
            extras::start_market(room, feed, now)?;
        }
        Ok(())
    }

    pub fn draw(ctx: Context<Draw>) -> Result<()> {
        extras::request(ctx)
    }
    pub fn fulfill(ctx: Context<Fulfill>, randomness: [u8; 32], room_id: [u8; 16]) -> Result<()> {
        extras::resolve(ctx, randomness, room_id)
    }
    pub fn sell(ctx: Context<Sell>) -> Result<()> {
        extras::sell_order(ctx)
    }

    pub fn copy_order(ctx: Context<Place>, strategy: u8, action_id: u32) -> Result<()> {
        check_magic(&ctx.accounts.magic_program.to_account_info())?;
        let now = Clock::get()?.unix_timestamp;
        let who = ctx.accounts.signer.key();
        let token = ctx.accounts.session_token.as_ref();
        if let Some(t) = token {
            require_keys_eq!(session_token_address(t.authority, who), t.key(), Fault::Session);
        }
        let room = &mut ctx.accounts.room;
        let seat = room.authorize(who, token.map(|t| &**t), now)?;
        room.place(seat, strategy, action_id, now)
    }

    pub fn settle(ctx: Context<Act>) -> Result<()> {
        let (_, now) = ctx.accounts.actor()?;
        ctx.accounts.room.settle(now)
    }

    pub fn finalize(ctx: Context<Finalize>) -> Result<()> {
        let room = &ctx.accounts.room;
        require!(matches!(room.phase, 3 | 4), Fault::Phase);
        MagicIntentBundleBuilder::new(
            ctx.accounts.payer.to_account_info(),
            ctx.accounts.magic_context.to_account_info(),
            ctx.accounts.magic_program.to_account_info(),
        )
        .commit_and_undelegate(&[room.to_account_info()])
        .build_and_invoke()?;
        Ok(())
    }

    pub fn claim(ctx: Context<Claim>) -> Result<()> {
        let room = &mut ctx.accounts.room;
        let who = &ctx.accounts.winner;
        let address = room.key();
        room.can_claim(who.key())?;
        let index = room.seat(who.key())?;
        let seat = &room.seats[index];
        let name = format!("Mirage #{} +{}c", seat.rank, seat.net);
        // Self-contained public metadata. No untrusted URL or hosted content is required.
        let data = format!(
            r#"{{"name":"{}","description":"Mirage Arena Devnet. No monetary value.","image":"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 300 300'%3E%3Crect width='300' height='300' fill='%23242529'/%3E%3Cpath d='M40 180L95 60l55 100 55-100 55 120' stroke='%23ffca96' stroke-width='9' fill='none'/%3E%3Ctext x='150' y='233' text-anchor='middle' font-size='24' fill='%23b8def3'%3E{}%3C/text%3E%3C/svg%3E","attributes":[{{"trait_type":"Room","value":"{}"}},{{"trait_type":"Rank","value":{}}},{{"trait_type":"Net cents","value":{}}}]}}"#,
            name, name, address, seat.rank, seat.net
        );
        let uri = format!(
            "data:application/json,{}",
            data.replace('%', "%25")
                .replace('#', "%23")
                .replace(' ', "%20")
        );
        CreateV2CpiBuilder::new(&ctx.accounts.core_program.to_account_info())
            .asset(&ctx.accounts.asset.to_account_info())
            .payer(&who.to_account_info())
            .owner(Some(&who.to_account_info()))
            .system_program(&ctx.accounts.system_program.to_account_info())
            .name(name)
            .uri(uri)
            .invoke_signed(&[&[PRIZE, address.as_ref(), &[ctx.bumps.asset]]])?;
        room.asset = ctx.accounts.asset.key();
        room.next()?;
        Ok(())
    }
}

#[derive(Accounts)]
#[instruction(id:[u8;16])]
pub struct Create<'info> {
    #[account(mut)]
    pub host: Signer<'info>,
    #[account(init,payer=host,space=8+Room::INIT_SPACE,seeds=[PREFIX,id.as_ref()],bump)]
    pub room: Box<Account<'info, Room>>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct PrepareSeat<'info> {
    pub signer: Signer<'info>,
    #[account(mut,seeds=[PREFIX,room.id.as_ref()],bump=room.bump)]
    pub room: Box<Account<'info, Room>>,
    pub session_token: Account<'info, SessionTokenV2>,
}

#[delegate]
#[derive(Accounts)]
pub struct DelegateRoom<'info> {
    #[account(mut)]
    pub payer: Signer<'info>,
    /// CHECK: owner, discriminator, PDA, bump and phase checked before delegation.
    #[account(mut, del)]
    pub room: UncheckedAccount<'info>,
}

#[derive(Accounts)]
pub struct Act<'info> {
    pub signer: Signer<'info>,
    #[account(mut,seeds=[PREFIX,room.id.as_ref()],bump=room.bump)]
    pub room: Box<Account<'info, Room>>,
    pub magic_program: Program<'info, MagicProgram>,
}
impl Act<'_> {
    fn actor(&self) -> Result<(Pubkey, i64)> {
        check_magic(&self.magic_program.to_account_info())?;
        Ok((self.signer.key(), Clock::get()?.unix_timestamp))
    }
}

#[derive(Accounts)]
pub struct Place<'info> {
    pub signer: Signer<'info>,
    #[account(mut,seeds=[PREFIX,room.id.as_ref()],bump=room.bump)]
    pub room: Box<Account<'info, Room>>,
    pub magic_program: Program<'info, MagicProgram>,
    pub session_token: Option<Account<'info, SessionTokenV2>>,
}

#[commit]
#[derive(Accounts)]
pub struct Finalize<'info> {
    #[account(mut)]
    pub payer: Signer<'info>,
    #[account(mut,seeds=[PREFIX,room.id.as_ref()],bump=room.bump)]
    pub room: Box<Account<'info, Room>>,
}

#[derive(Accounts)]
pub struct Claim<'info> {
    #[account(mut)]
    pub winner: Signer<'info>,
    #[account(mut,seeds=[PREFIX,room.id.as_ref()],bump=room.bump)]
    pub room: Box<Account<'info, Room>>,
    /// CHECK: deterministic PDA signs only this asset creation CPI.
    #[account(mut,seeds=[PRIZE,room.key().as_ref()],bump)]
    pub asset: UncheckedAccount<'info>,
    pub system_program: Program<'info, System>,
    /// CHECK: fixed Metaplex Core address.
    #[account(address=mpl_core::ID,executable)]
    pub core_program: UncheckedAccount<'info>,
    /// CHECK: this native ER-only program must be absent on L1.
    #[account(address=MagicProgram::id(),constraint = !magic_program.executable @ Fault::WrongLayer)]
    pub magic_program: UncheckedAccount<'info>,
}
