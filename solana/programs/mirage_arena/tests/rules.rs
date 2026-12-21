use anchor_lang::prelude::*;
use mirage_arena::{price, session_token_address, Room, ID};
use session_keys::SessionTokenV2;

fn player(i: u8) -> Pubkey {
    Pubkey::new_from_array([i; 32])
}
fn lobby(mode: u8, capacity: u8) -> Room {
    let mut room = Room::default();
    room.initialize([1; 16], 2, mode, capacity, player(1), 1000)
        .unwrap();
    room.phase = 1;
    for i in 1..=capacity {
        room.join(player(i), 1001).unwrap();
        room.ready(player(i), 1002).unwrap();
    }
    room
}

fn new_table() -> Room {
    let mut room = Room::default();
    room.initialize([1; 16], 2, 1, 2, player(1), 1000).unwrap();
    room
}

fn permit(owner: u8, signer: u8, valid_until: i64) -> (Pubkey, SessionTokenV2) {
    let authority = player(owner);
    let session_signer = player(signer);
    (
        session_token_address(authority, session_signer),
        SessionTokenV2 {
            authority,
            target_program: ID,
            session_signer,
            fee_payer: authority,
            valid_until,
        },
    )
}

#[test]
fn prepared_guest_keeps_wallet_identity_and_claim_rights() {
    let mut room = new_table();
    let (address, token) = permit(2, 12, 1312);
    room.prepare_seat(player(2), address, &token, 1002).unwrap();
    assert_eq!((room.phase, room.count, room.seq), (0, 2, 2));
    assert!(!room.seats[0].ready);
    assert!(room.seats[1].ready);
    assert_eq!(room.seats[1].wallet, player(2));
    assert_eq!(room.seats[1].expires, 1302);
    assert!(room.authorize(player(12), Some(&token), 1302).is_err());
    assert!(room.start(1003).is_err());
    room.phase = 1;
    room.ready(player(1), 1004).unwrap();
    room.start(1005).unwrap();
    let guest = room.authorize(player(12), Some(&token), 1006).unwrap();
    assert_eq!(guest, 1);
    room.place(guest, 1, 17, 1006).unwrap();
    assert!(room.place(guest, 2, 18, 1007).is_err());
    room.place(0, 2, 37, 1008).unwrap();
    room.settle(1009).unwrap();
    assert_eq!((room.seats[1].rank, room.seats[1].net), (8, 50));
    assert_eq!(room.seats[0].net, 20);
    assert_eq!(room.winner, player(2));
    assert!(room.can_claim(player(12)).is_err());
    room.can_claim(player(2)).unwrap();
    assert!(room.authorize(player(12), Some(&token), 1010).is_err());
}

#[test]
fn preparation_rejects_bad_token_scope_address_time_and_phase() {
    let mut room = new_table();
    let (address, mut token) = permit(2, 12, 1200);
    assert!(room.prepare_seat(player(1), address, &token, 1002).is_err());
    assert!(room
        .prepare_seat(player(2), player(8), &token, 1002)
        .is_err());
    token.target_program = player(7);
    assert!(room.prepare_seat(player(2), address, &token, 1002).is_err());
    for (owner, key, expiry, now) in [
        (2, 12, 1200, 999),
        (2, 12, 1400, 1300),
        (2, 12, 1002, 1002),
        (2, 12, 1313, 1002),
        (2, 1, 1200, 1002),
        (2, 2, 1200, 1002),
        (2, 0, 1200, 1002),
        (0, 12, 1200, 1002),
    ] {
        let (address, token) = permit(owner, key, expiry);
        assert!(room
            .prepare_seat(player(owner), address, &token, now)
            .is_err());
    }
    let (address, token) = permit(2, 12, 1200);
    for mode in [0, 2, 3] {
        room.mode = mode;
        assert!(room.prepare_seat(player(2), address, &token, 1002).is_err());
    }
    room.mode = 1;
    for phase in 1..=4 {
        room.phase = phase;
        assert!(room.prepare_seat(player(2), address, &token, 1002).is_err());
    }
    assert_eq!((room.count, room.seq), (1, 1));
    assert_eq!(room.seats[1].wallet, Pubkey::default());
}

#[test]
fn prepared_seats_are_unique_and_expired_lobby_clears_both() {
    let mut room = new_table();
    let (guest_address, guest) = permit(2, 12, 1305);
    room.prepare_seat(player(2), guest_address, &guest, 1010)
        .unwrap();
    for (owner, key) in [(2, 13), (3, 13), (1, 12), (1, 2)] {
        let (address, token) = permit(owner, key, 1290);
        assert!(room
            .prepare_seat(player(owner), address, &token, 1011)
            .is_err());
    }
    let (address, host) = permit(1, 11, 1310);
    room.prepare_seat(player(1), address, &host, 1012).unwrap();
    let (address, replacement) = permit(1, 15, 1300);
    assert!(room
        .prepare_seat(player(1), address, &replacement, 1013)
        .is_err());
    assert_eq!((room.count, room.seq), (2, 3));
    assert_eq!(room.authorize(player(11), Some(&host), 1014).unwrap(), 0);
    assert_eq!(room.authorize(player(12), Some(&guest), 1014).unwrap(), 1);
    room.phase = 1;
    room.settle(1300).unwrap();
    assert_eq!(room.phase, 4);
    for seat in &room.seats[..2] {
        assert_eq!(seat.session, Pubkey::default());
        assert_eq!(seat.expires, 0);
    }
}

#[test]
fn generated_typescript_reference_matches_rust() {
    let cases = std::fs::read_to_string(
        std::env::var("ARENA_VECTORS")
            .expect("Use tools/arena/chain/check.sh to generate reference cases."),
    )
    .unwrap();
    let mut count = 0;
    for line in cases.lines() {
        let row: Vec<i64> = line.split(',').map(|n| n.parse().unwrap()).collect();
        assert_eq!(row.len(), 5);
        let quote = price(
            (row[0] + 1).try_into().unwrap(),
            (row[1] + 1).try_into().unwrap(),
            8,
        )
        .unwrap();
        let actual = match quote {
            Some((ask, bid)) => [ask as i64, bid as i64, bid as i64 - ask as i64],
            None => [-9999; 3],
        };
        assert_eq!(actual, row[2..], "case {line}");
        count += 1;
    }
    assert_eq!(count, 1226);
}

#[test]
fn bounds_capacity_overflow_and_deadline() {
    let mut room = lobby(0, 8);
    assert_eq!(room.count, 8);
    assert!(room.join(player(9), 1002).is_err());
    assert!(room.place(8, 1, 1, 1002).is_err());
    assert!(room.can_claim(player(1)).is_err());
    room.start(1010).unwrap();
    assert_eq!(room.deadline, 1070);
    assert!(room.place(0, 1, 1, 1009).is_err());
    room.place(0, 1, 1, 1013).unwrap();
    assert_eq!((room.flash, room.harbor, room.ticks), (2, 1, 1));
    let seq = room.seq;
    room.place(0, 1, 1, 1014).unwrap();
    assert_eq!(room.seq, seq);
    assert!(room.place(0, 2, 1, 1014).is_err());
    room.place(1, 1, 1, 1069).unwrap();
    assert_eq!((room.flash, room.harbor, room.ticks), (21, 19, 19));
    assert_eq!(room.seats[1].status, 1); // A miss, never a closed flat result.
    assert!(room.place(2, 1, 2, 1070).is_err());
    assert!(room.settle(1069).is_err());
    room.settle(1070).unwrap();
    assert_eq!(room.winner, player(1));
    let done = room.seq;
    room.settle(3000).unwrap();
    assert_eq!(room.seq, done);
    let mut bytes = Vec::new();
    room.try_serialize(&mut bytes).unwrap();
    assert_eq!(bytes.len(), 8 + Room::INIT_SPACE);
    assert_eq!(bytes.len(), 1467);
    room.seq = u32::MAX;
    assert!(room.next().is_err());
    assert!(price(0, 1, 8).is_err());
    assert!(price(1, 0, 8).is_err());
    assert!(price(1, 1, 6).is_err());
    assert!(price(1, u16::MAX, 8).unwrap().is_none());
}

#[test]
fn insufficient_participation_ties_abandonment_and_timeout() {
    let mut abandoned = lobby(0, 2);
    assert!(abandoned.settle(1299).is_err());
    abandoned.settle(1300).unwrap();
    assert_eq!(abandoned.phase, 4);
    assert!(abandoned.start(1301).is_err());
    let mut solo = lobby(1, 2);
    solo.start(1010).unwrap();
    solo.place(0, 1, 17, 1011).unwrap();
    solo.settle(1070).unwrap();
    assert!(solo.can_claim(player(1)).is_err());
    assert_eq!(solo.winner, Pubkey::default());
    let mut tied = lobby(0, 2);
    tied.start(1010).unwrap();
    tied.place(1, 2, 23, 1011).unwrap();
    tied.place(0, 2, 23, 1011).unwrap();
    tied.settle(1011).unwrap();
    assert_eq!(tied.winner, player(2));
    let mut losing = lobby(0, 2);
    losing.start(1010).unwrap();
    losing.place(0, 1, 1, 1069).unwrap();
    losing.place(1, 1, 1, 1069).unwrap();
    losing.settle(1070).unwrap();
    assert_eq!(losing.winner, Pubkey::default());
}

#[test]
fn session_binding_authority_expiry_revocation_and_scope() {
    let mut room = lobby(1, 2);
    let who = player(1);
    let key = player(3);
    let mut token = SessionTokenV2 {
        authority: who,
        target_program: ID,
        session_signer: key,
        fee_payer: who,
        valid_until: 1035,
    };
    assert!(room.authorize(key, Some(&token), 1003).is_err());
    assert!(room.bind(who, player(2), 1030, 1003).is_err());
    assert!(room.bind(who, key, 1390, 1003).is_err());
    room.bind(who, key, 1030, 1003).unwrap();
    assert!(room.bind(player(2), key, 1030, 1003).is_err());
    assert!(room.authorize(key, None, 1004).is_err());
    assert_eq!(room.authorize(key, Some(&token), 1004).unwrap(), 0);
    assert!(room.authorize(key, Some(&token), 1030).is_err());
    assert!(room.authorize(player(4), Some(&token), 1004).is_err());
    assert!(lobby(1, 2).authorize(key, Some(&token), 1004).is_err());
    token.target_program = player(5);
    assert!(room.authorize(key, Some(&token), 1004).is_err());
    token.target_program = ID;
    room.revoke(who).unwrap();
    assert!(room.authorize(key, Some(&token), 1004).is_err());
    room.bind(who, key, 1090, 1004).unwrap();
    assert!(room.authorize(key, Some(&token), 1035).is_err());
    assert!(room.can_claim(key).is_err());
}

#[test]
fn market_expiry_and_randomness_locks() {
    let mut market = lobby(2, 2);
    market.start(1010).unwrap();
    market.place(1, 2, 1, 1011).unwrap();
    market.place(0, 1, 1, 1011).unwrap();
    assert!(market.settle(1012).is_err());
    market.settle(1070).unwrap();
    assert_eq!(market.seats[0].status, 4);
    assert_eq!(market.winner, Pubkey::default());
    let mut random = lobby(3, 2);
    random.lab.draw_at = 1010;
    assert!(random.start(1011).is_err());
    assert!(random.settle(1069).is_err());
    random.settle(1070).unwrap();
    assert_eq!(random.phase, 4);
    for (index, depth) in [8, 4, 12, 16].into_iter().enumerate() {
        let mut selected = lobby(3, 2);
        selected.lab.draw_at = 1010;
        selected.lab.scenario = index as u8 + 1;
        selected.start(1011).unwrap();
        assert_eq!(mirage_arena::flash_depth(&selected), depth);
        assert_eq!(price(1, depth, depth).unwrap().unwrap().0, 10000);
        assert_eq!(price(1, depth + 1, depth).unwrap().unwrap().0, 10100);
    }
}
