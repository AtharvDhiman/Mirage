use super::*;

#[account]
#[derive(InitSpace, Default)]
pub struct Room {
    pub id: [u8; 16],
    pub bump: u8,
    pub host: Pubkey,
    pub mode: u8,
    pub capacity: u8,
    pub phase: u8,
    pub count: u8,
    pub seq: u32,
    pub created_at: i64,
    pub started_at: i64,
    pub deadline: i64,
    pub settled_at: i64,
    pub flash: u16,
    pub harbor: u16,
    pub ticks: u8,
    pub winner: Pubkey,
    pub asset: Pubkey,
    pub seats: [Seat; 8],
    pub lab: LabState,
}

#[derive(AnchorSerialize, AnchorDeserialize, InitSpace, Default, Copy, Clone)]
pub struct Seat {
    pub wallet: Pubkey,
    pub ready: bool,
    pub session: Pubkey,
    pub expires: i64,
    pub strategy: u8,
    pub action_id: u32,
    pub seq: u32,
    pub accepted_at: i64,
    pub rank: u16,
    pub entry: u64,
    pub exit: u64,
    pub net: i64,
    pub status: u8,
}

#[error_code]
pub enum Fault {
    #[msg("Unexpected layer")]
    WrongLayer,
    #[msg("Wrong room or invalid rules")]
    Room,
    #[msg("Action unavailable in this phase")]
    Phase,
    #[msg("Session revoked, expired or out of scope")]
    Session,
    #[msg("Missing verified price feed")]
    Feed,
    #[msg("Wallet not seated")]
    SeatMissing,
    #[msg("All seats taken")]
    Full,
    #[msg("Lobby not ready")]
    NotReady,
    #[msg("Outside the decision window")]
    Time,
    #[msg("Only Flash or Harbor supported")]
    Strategy,
    #[msg("Conflicting order")]
    Duplicate,
    #[msg("Overflow")]
    Overflow,
    #[msg("No eligible unclaimed award")]
    NoAward,
    #[msg("Stale or invalid price. Wait for a fresh update within the round.")]
    Price,
    #[msg("Cannot close this position")]
    Position,
    #[msg("Only a ready, locked random room can request once")]
    Draw,
    #[msg("Stale, replayed or mismatched callback")]
    Callback,
}

const ZERO: Pubkey = Pubkey::new_from_array([0; 32]);

pub fn price(strategy: u8, rank: u16, cheap: u16) -> Result<Option<(u64, u64)>> {
    require!(rank > 0 && [4, 8, 12, 16].contains(&cheap), Fault::Room);
    let (entry, exit) = match strategy {
        1 => (
            if rank <= cheap {
                10000
            } else if rank <= 20 {
                10100
            } else {
                10200
            },
            10050,
        ),
        2 => (
            if rank <= 60 {
                10000
            } else if rank <= 80 {
                10040
            } else {
                10200
            },
            10020,
        ),
        _ => return err!(Fault::Strategy),
    };
    // The third ask is above the immutable 101 dollar cap for a one-unit order.
    Ok(if entry > 10100 {
        None
    } else {
        Some((entry, exit))
    })
}

fn plus(t: i64, delta: i64) -> Result<i64> {
    t.checked_add(delta).ok_or_else(|| error!(Fault::Overflow))
}
impl Room {
    pub fn initialize(
        &mut self,
        id: [u8; 16],
        bump: u8,
        mode: u8,
        capacity: u8,
        host: Pubkey,
        now: i64,
    ) -> Result<()> {
        require!(
            (2..=8).contains(&capacity)
                && mode <= 3
                && (mode != 1 || capacity == 2)
                && id != [0; 16]
                && host != ZERO,
            Fault::Room
        );
        self.id = id;
        self.bump = bump;
        self.host = host;
        self.mode = mode;
        self.capacity = capacity;
        self.created_at = now;
        self.seats[0].wallet = host;
        self.count = 1;
        self.seq = 1;
        Ok(())
    }
    pub fn next(&mut self) -> Result<u32> {
        self.seq = self.seq.checked_add(1).ok_or(Fault::Overflow)?;
        Ok(self.seq)
    }
    pub fn seat(&self, who: Pubkey) -> Result<usize> {
        self.seats[..self.count as usize]
            .iter()
            .position(|s| s.wallet == who)
            .ok_or_else(|| error!(Fault::SeatMissing))
    }
    pub fn authorize(
        &self,
        who: Pubkey,
        token: Option<&SessionTokenV2>,
        now: i64,
    ) -> Result<usize> {
        let Some(t) = token else {
            return self.seat(who);
        };
        let i = self.seat(t.authority)?;
        let seat = &self.seats[i];
        require!(
            who != ZERO
                && t.target_program == crate::ID
                && t.session_signer == who
                && seat.session == who
                && now < seat.expires
                && now < t.valid_until,
            Fault::Session
        );
        Ok(i)
    }
    // A wallet can prepare its own seat while Solana still owns the room state.
    // Only its bound session can copy an order on the rollup on its behalf.
    pub fn prepare_seat(
        &mut self,
        who: Pubkey,
        address: Pubkey,
        token: &SessionTokenV2,
        now: i64,
    ) -> Result<()> {
        require!(self.phase == 0, Fault::Phase);
        require!(
            self.mode == 1 && self.capacity == 2 && (1..=2).contains(&self.count),
            Fault::Room
        );
        require!(
            now >= self.created_at && now < plus(self.created_at, 300)?,
            Fault::Time
        );
        let key = token.session_signer;
        require!(
            who != ZERO
                && token.authority == who
                && token.target_program == crate::ID
                && key != ZERO
                && key != who
                && token.valid_until > now
                && token.valid_until <= plus(now, 310)?
                && !self.seats.iter().any(|s| {
                    s.session == who || s.wallet == key || s.session == key
                }),
            Fault::Session
        );
        require_keys_eq!(session_token_address(who, key), address, Fault::Session);
        let index = if who == self.host {
            0
        } else {
            require!(self.count == 1, Fault::Full);
            1
        };
        let seat = &self.seats[index];
        require!(!seat.ready && seat.session == ZERO, Fault::Duplicate);
        // Allow clock skew in the signed token, never in the room permission.
        let expires = token.valid_until.min(plus(now, 300)?);
        self.next()?;
        if index == 1 {
            self.count = 2;
        }
        let seat = &mut self.seats[index];
        seat.wallet = who;
        seat.session = key;
        seat.expires = expires;
        seat.ready = true;
        Ok(())
    }
    fn lobby(&self, now: i64) -> Result<()> {
        require!(
            self.phase == 1 && now >= self.created_at && now < plus(self.created_at, 300)?,
            Fault::Time
        );
        Ok(())
    }
    pub fn join(&mut self, who: Pubkey, now: i64) -> Result<()> {
        self.lobby(now)?;
        if self.seat(who).is_ok() {
            return Ok(());
        }
        require!(
            self.lab.draw_at == 0 && self.count < self.capacity && self.capacity <= 8,
            Fault::Full
        );
        require!(
            who != ZERO && !self.seats.iter().any(|s| s.session == who),
            Fault::Session
        );
        self.seats[self.count as usize].wallet = who;
        self.count = self.count.checked_add(1).ok_or(Fault::Overflow)?;
        self.next()?;
        Ok(())
    }
    pub fn ready(&mut self, who: Pubkey, now: i64) -> Result<()> {
        self.lobby(now)?;
        let i = self.seat(who)?;
        if !self.seats[i].ready {
            require!(self.lab.draw_at == 0, Fault::Phase);
            self.seats[i].ready = true;
            self.next()?;
        }
        Ok(())
    }
    pub fn bind(&mut self, who: Pubkey, key: Pubkey, expires: i64, now: i64) -> Result<()> {
        let i = self.seat(who)?;
        require!(
            matches!(self.phase, 1 | 2)
                && key != ZERO
                && expires > now
                && expires <= plus(now, 360)?,
            Fault::Session
        );
        require!(
            !self
                .seats
                .iter()
                .any(|s| s.wallet == key || (s.wallet != who && s.session == key)),
            Fault::Session
        );
        self.seats[i].session = key;
        self.seats[i].expires = expires;
        self.next()?;
        Ok(())
    }
    pub fn revoke(&mut self, who: Pubkey) -> Result<()> {
        require!(matches!(self.phase, 1 | 2), Fault::Phase);
        let i = self.seat(who)?;
        self.seats[i].session = ZERO;
        self.seats[i].expires = 0;
        self.next()?;
        Ok(())
    }
    pub fn start(&mut self, now: i64) -> Result<()> {
        self.lobby(now)?;
        require!(
            self.count == self.capacity
                && self.seats[..self.count as usize].iter().all(|s| s.ready),
            Fault::NotReady
        );
        require!(
            self.mode != 3 || (self.lab.draw_at > 0 && self.lab.scenario > 0),
            Fault::NotReady
        );
        self.started_at = now;
        self.deadline = plus(now, 60)?;
        self.phase = 2;
        if self.mode == 1 {
            self.flash = 7;
        }
        self.next()?;
        Ok(())
    }
    fn pressure(&mut self, now: i64) -> Result<()> {
        if !matches!(self.mode, 0 | 3) {
            return Ok(());
        }
        let elapsed = now.checked_sub(self.started_at).ok_or(Fault::Overflow)?;
        let target = u8::try_from((elapsed / 3).min(19)).map_err(|_| error!(Fault::Time))?;
        let arrivals = target.checked_sub(self.ticks).ok_or(Fault::Time)? as u16;
        // One deterministic Flash then one Harbor buy per tick. Each has an independent cursor.
        self.flash = self.flash.checked_add(arrivals).ok_or(Fault::Overflow)?;
        self.harbor = self.harbor.checked_add(arrivals).ok_or(Fault::Overflow)?;
        self.ticks = target;
        Ok(())
    }
    pub fn place(&mut self, i: usize, strategy: u8, action_id: u32, now: i64) -> Result<()> {
        require!(i < self.count as usize && action_id > 0, Fault::SeatMissing);
        let seat = &self.seats[i];
        if seat.action_id != 0 {
            require!(
                seat.action_id == action_id && seat.strategy == strategy,
                Fault::Duplicate
            );
            return Ok(());
        }
        require!(
            self.phase == 2 && now >= self.started_at && now < self.deadline,
            Fault::Time
        );
        require!(matches!(strategy, 1 | 2), Fault::Strategy);
        self.pressure(now)?;
        let cursor = if strategy == 1 {
            &mut self.flash
        } else {
            &mut self.harbor
        };
        *cursor = cursor.checked_add(1).ok_or(Fault::Overflow)?;
        let rank = *cursor;
        let seq = self.next()?;
        let quote = price(strategy, rank, flash_depth(self))?;
        let seat = &mut self.seats[i];
        seat.strategy = strategy;
        seat.seq = seq;
        seat.rank = rank;
        seat.accepted_at = now;
        seat.action_id = action_id;
        if let Some((ask, _)) = quote {
            seat.entry = ask;
            seat.status = 2;
        } else {
            seat.status = 1;
        }
        Ok(())
    }
    pub fn settle(&mut self, now: i64) -> Result<()> {
        if matches!(self.phase, 3 | 4) {
            return Ok(());
        }
        if self.phase == 1 {
            let vrf_expired = self.mode == 3
                && self.lab.draw_at > 0
                && self.lab.scenario == 0
                && now >= plus(self.lab.draw_at, 60)?;
            require!(
                vrf_expired || now >= plus(self.created_at, 300)?,
                Fault::Time
            );
            for seat in self.seats.iter_mut().take(self.count as usize) {
                seat.session = ZERO;
                seat.expires = 0;
            }
            self.phase = 4;
            self.settled_at = now;
            self.next()?;
            return Ok(());
        }
        require!(self.phase == 2 && now >= self.started_at, Fault::Phase);
        let seats = &self.seats[..self.count as usize];
        let done = seats
            .iter()
            .all(|s| s.action_id > 0 && (self.mode != 2 || s.status != 2));
        require!(done || now >= self.deadline, Fault::Time);
        self.pressure(now)?;
        if self.mode == 2 {
            expire_market(self)?;
        }
        let cheap = flash_depth(self);
        let mut actions = 0;
        let mut unresolved = false;
        let mut best: Option<(i64, u32, Pubkey)> = None;
        for seat in self.seats.iter_mut().take(self.count as usize) {
            seat.session = ZERO;
            seat.expires = 0;
            if seat.action_id == 0 {
                continue;
            }
            actions += 1;
            if seat.status == 2 {
                let (_, exit) = price(seat.strategy, seat.rank, cheap)?.ok_or(Fault::Strategy)?;
                seat.exit = exit;
                seat.net = i64::try_from(i128::from(exit) - i128::from(seat.entry))
                    .map_err(|_| error!(Fault::Overflow))?;
                seat.status = 3;
            }
            if seat.status == 4 {
                unresolved = true;
            }
            if seat.status == 3 && seat.net > 0 {
                let score = (-seat.net, seat.seq, seat.wallet);
                if best.is_none_or(|v| score < v) {
                    best = Some(score);
                }
            }
        }
        if actions >= 2 && !unresolved {
            self.winner = best.map_or(ZERO, |(_, _, wallet)| wallet);
        }
        self.phase = 3;
        self.settled_at = now;
        self.next()?;
        Ok(())
    }
    pub fn can_claim(&self, who: Pubkey) -> Result<()> {
        require!(
            self.phase == 3 && self.asset == ZERO && who != ZERO && self.winner == who,
            Fault::NoAward
        );
        Ok(())
    }
}
