use anchor_lang::prelude::*;
use mirage_arena::{price, Room, ID};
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
