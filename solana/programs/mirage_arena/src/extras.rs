//! Alternate room economics. The program accepts no prices or random outcomes from users.
use crate::{check_magic, instruction, Room, ID};
use anchor_lang::prelude::*;
use ephemeral_rollups_sdk::{
    anchor::{vrf, vrf_callback},
    vrf::{
        consts::DEFAULT_EPHEMERAL_QUEUE,
        instructions::{create_request_scoped_randomness_ix, RequestRandomnessParams},
        types::SerializableAccountMeta,
    },
};

pub const FEED: Pubkey = pubkey!("ENYwebBThHzmzwPLAQvCucUTsjyfBSZdD9ViXksS4jPu");
pub const PROVIDER: Pubkey = pubkey!("PriCems5tHihc6UDXDjzjeawomAwBduWMGAi8ZUjppd");
const DISC: [u8; 8] = [0xea, 0xa1, 0x0e, 0x24, 0xac, 0xef, 0x0f, 0xe8];

#[derive(AnchorSerialize, AnchorDeserialize, Clone, Copy, Default, InitSpace)]
pub struct Observation {
    pub price: i64, // SOL/USD feed 6, units of 10^-8 USD
    pub confidence: u64,
    pub published: i64,
    pub observed: i64,
    pub sequence: u32,
}

#[derive(AnchorSerialize, AnchorDeserialize, Clone, Copy, Default, InitSpace)]
pub struct LabState {
    pub opening: Observation,
    pub sales: [Observation; 8], // indexed by seat, zero for no sale
    pub draw_at: i64,
    pub scenario: u8, // 0 pending, 1..4 published mapping
    pub randomness: [u8; 32],
}

use crate::Fault as LabError;

fn decode(data: &[u8], now: i64, seq: u32) -> Result<Observation> {
    // Pinned MagicBlock PriceUpdateV2-compatible layout, full verification.
    require!(
        data.len() == 144
            && data[..8] == DISC
            && data[40] == 1
            && data[41..73] == FEED.to_bytes()
            && data[89..93] == 8i32.to_le_bytes(),
        LabError::Feed
    );
    let word = |i: usize| -> Result<[u8; 8]> {
        data[i..i + 8]
            .try_into()
            .map_err(|_| error!(LabError::Feed))
    };
    let price = i64::from_le_bytes(word(73)?);
    let confidence = u64::from_le_bytes(word(81)?);
    let published = i64::from_le_bytes(word(93)?);
    require!(
        price > 0
            && price <= 100_000_000_000_000
            && published > 0
            && (confidence as u128) * 100 <= price as u128
            && (-5..=20).contains(&(now as i128 - published as i128)),
        LabError::Price
    );
    Ok(Observation {
        price,
        confidence,
        published,
        observed: now,
        sequence: seq,
    })
}

fn read(feed: &AccountInfo, now: i64, seq: u32) -> Result<Observation> {
    require_keys_eq!(feed.key(), FEED, LabError::Feed);
    require_keys_eq!(*feed.owner, PROVIDER, LabError::Feed);
    require!(!feed.executable, LabError::Feed);
    decode(&feed.try_borrow_data()?, now, seq)
}

pub fn start_market(room: &mut Room, feed: &AccountInfo, now: i64) -> Result<()> {
    require!(
        room.mode == 2 && room.lab.opening.price == 0,
        LabError::Position
    );
    room.lab.opening = read(feed, now, room.seq)?;
    Ok(())
}

fn bid(open: i64, current: i64, strategy: u8, sold: usize) -> Result<u64> {
    require!(open > 0 && current > 0 && sold < 8, LabError::Price);
    let base: i128 = match (strategy, sold) {
        (1, 0) => 10050,
        (1, _) => 10000,
        (2, 0..=3) => 10020,
        (2, _) => 9995,
        _ => return err!(LabError::Position),
    };
    let change = ((current as i128 - open as i128) * 10000 / open as i128).clamp(-500, 500);
    u64::try_from(base * (10000 + change) / 10000).map_err(|_| error!(LabError::Price))
}

#[derive(Accounts)]
pub struct Sell<'info> {
    pub signer: Signer<'info>,
    #[account(mut, seeds=[b"arena-v1",room.id.as_ref()], bump=room.bump)]
    pub room: Box<Account<'info, Room>>,
    /// CHECK: pinned owner, key, layout and price bounds in read()
    pub feed: UncheckedAccount<'info>,
    /// CHECK: validated by check_magic
    pub magic_program: UncheckedAccount<'info>,
}

pub fn sell_order(ctx: Context<Sell>) -> Result<()> {
    check_magic(&ctx.accounts.magic_program.to_account_info())?;
    let room = &mut ctx.accounts.room;
    let now = Clock::get()?.unix_timestamp;
    require!(
        room.mode == 2 && room.phase == 2 && now >= room.started_at && now < room.deadline,
        LabError::Position
    );
    let idx = room.authorize(ctx.accounts.signer.key(), None, now)?;
    let seat = &room.seats[idx];
    require!(
        seat.status == 2 && seat.entry > 0 && room.lab.sales[idx].sequence == 0,
        LabError::Position
    );
    let strategy = seat.strategy;
    let sold = room
        .seats
        .iter()
        .filter(|s| s.strategy == strategy && s.status == 3)
        .count();
    let seq = room.next()?;
    let fresh = read(&ctx.accounts.feed.to_account_info(), now, seq)?;
    let previous = room
        .lab
        .sales
        .iter()
        .map(|x| x.published)
        .max()
        .unwrap_or_default();
    require!(
        fresh.published >= room.lab.opening.published.max(previous),
        LabError::Price
    );
    let exit = bid(room.lab.opening.price, fresh.price, strategy, sold)?;
    let seat = &mut room.seats[idx];
    seat.exit = exit;
    seat.net =
        i64::try_from(exit as i128 - seat.entry as i128).map_err(|_| error!(LabError::Price))?;
    seat.status = 3;
    room.lab.sales[idx] = fresh;
    Ok(())
}

pub fn expire_market(room: &mut Room) -> Result<()> {
    require!(room.mode == 2, LabError::Position);
    for seat in &mut room.seats {
        if seat.status == 2 {
            seat.status = 4;
        }
    }
    Ok(())
}

pub fn flash_depth(room: &Room) -> u16 {
    if room.mode == 3 {
        match room.lab.scenario {
            2 => 4,
            3 => 12,
            4 => 16,
            _ => 8,
        }
    } else {
        8
    }
}

#[vrf]
#[derive(Accounts)]
pub struct Draw<'info> {
    #[account(mut)]
    pub payer: Signer<'info>,
    #[account(mut, seeds=[b"arena-v1",room.id.as_ref()], bump=room.bump)]
    pub room: Box<Account<'info, Room>>,
    /// CHECK: fixed MagicBlock delegated VRF queue
    #[account(mut, address = DEFAULT_EPHEMERAL_QUEUE)]
    pub oracle_queue: UncheckedAccount<'info>,
    /// CHECK: validated by check_magic
    pub magic_program: UncheckedAccount<'info>,
}

pub fn request(ctx: Context<Draw>) -> Result<()> {
    check_magic(&ctx.accounts.magic_program.to_account_info())?;
    let now = Clock::get()?.unix_timestamp;
    let room = &mut ctx.accounts.room;
    let payer = ctx.accounts.payer.key();
    require!(
        room.mode == 3
            && room.phase == 1
            && room.lab.draw_at == 0
            && (0..300).contains(&(now as i128 - room.created_at as i128))
            && room.count >= 2
            && room.count == room.capacity
            && room.capacity <= 8
            && room.seats[..room.count as usize].iter().all(|s| s.ready)
            && room.seats[..room.count as usize]
                .iter()
                .any(|s| s.wallet == payer),
        LabError::Draw
    );
    room.lab.draw_at = now;
    room.next()?;
    let ix = create_request_scoped_randomness_ix(RequestRandomnessParams {
        payer,
        oracle_queue: ctx.accounts.oracle_queue.key(),
        callback_program_id: ID,
        callback_discriminator: instruction::Fulfill::DISCRIMINATOR.to_vec(),
        caller_seed: room.key().to_bytes(),
        accounts_metas: Some(vec![
            SerializableAccountMeta {
                pubkey: room.key(),
                is_signer: false,
                is_writable: true,
            },
            SerializableAccountMeta {
                pubkey: ctx.accounts.magic_program.key(),
                is_signer: false,
                is_writable: false,
            },
        ]),
        callback_args: Some(room.id.to_vec()),
        ..Default::default()
    });
    ctx.accounts
        .invoke_signed_vrf(&ctx.accounts.payer.to_account_info(), &ix)?;
    Ok(())
}

// Scoped per-program VRF signer is injected and authenticated by the SDK.
#[vrf_callback]
#[derive(Accounts)]
pub struct Fulfill<'info> {
    #[account(mut, seeds=[b"arena-v1",room.id.as_ref()], bump=room.bump)]
    pub room: Box<Account<'info, Room>>,
    /// CHECK: validated by check_magic
    pub magic_program: UncheckedAccount<'info>,
}

pub fn resolve(ctx: Context<Fulfill>, randomness: [u8; 32], room_id: [u8; 16]) -> Result<()> {
    check_magic(&ctx.accounts.magic_program.to_account_info())?;
    let room = &mut ctx.accounts.room;
    let now = Clock::get()?.unix_timestamp;
    require!(
        room.mode == 3
            && room.phase == 1
            && room.id == room_id
            && room.lab.draw_at > 0
            && room.lab.scenario == 0
            && (0..60).contains(&(now as i128 - room.lab.draw_at as i128)),
        LabError::Callback
    );
    room.lab.randomness = randomness;
    room.lab.scenario = 1 + randomness[0] % 4;
    room.next()?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn oracle_sell_consumption_and_limits() {
        assert_eq!(bid(100, 100, 1, 0).unwrap(), 10050);
        assert_eq!(bid(100, 100, 1, 1).unwrap(), 10000);
        assert_eq!(bid(100, 100, 2, 4).unwrap(), 9995);
        assert_eq!(bid(100, 250, 1, 1).unwrap(), 10500);
        assert_eq!(bid(100, 30, 1, 1).unwrap(), 9500);
        assert!(bid(100, 100, 1, 8).is_err());
        assert!(bid(0, 100, 1, 1).is_err());
        assert!(LabState::INIT_SPACE < 900);
    }
    #[test]
    fn oracle_strict_layout_and_freshness() {
        let mut data = [0; 144];
        data[..8].copy_from_slice(&DISC);
        data[40] = 1;
        data[41..73].copy_from_slice(&FEED.to_bytes());
        data[73..81].copy_from_slice(&500i64.to_le_bytes());
        data[89..93].copy_from_slice(&8i32.to_le_bytes());
        data[93..101].copy_from_slice(&970i64.to_le_bytes());
        assert_eq!(decode(&data, 990, 3).unwrap().price, 500);
        assert!(decode(&data, 991, 3).is_err());
        assert!(decode(&data, 964, 3).is_err());
        for i in [0, 40, 41, 89] {
            data[i] ^= 1;
            assert!(decode(&data, 980, 3).is_err());
            data[i] ^= 1;
        }
    }
}
