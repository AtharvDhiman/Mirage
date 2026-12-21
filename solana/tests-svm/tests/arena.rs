use anchor_lang::{prelude::*, system_program, InstructionData};
use ephemeral_rollups_sdk::{
    anchor::{DelegationProgram, MagicProgram},
    consts::MAGIC_CONTEXT_ID,
    pda::{
        delegate_buffer_pda_from_delegated_account_and_owner_program,
        delegation_metadata_pda_from_delegated_account,
        delegation_record_pda_from_delegated_account,
    },
};
use magicsvm::{
    MagicSVM,
    TransactionTarget::{self, Base, Ephemeral as Er},
};
use mirage_arena::{accounts as a, instruction as ix, Room, ID, PREFIX, PRIZE};
use solana_instruction::Instruction;
use solana_keypair::Keypair;
use solana_message::Message;
use solana_signer::Signer as SolanaSigner;
use solana_transaction::Transaction;

fn run(
    vm: &mut MagicSVM,
    layer: TransactionTarget,
    payer: &Keypair,
    data: impl InstructionData,
    accts: impl ToAccountMetas,
    ok: bool,
) {
    let label = std::any::type_name_of_val(&data);
    let i = Instruction {
        program_id: ID,
        accounts: accts.to_account_metas(None),
        data: data.data(),
    };
    let t = Transaction::new(
        &[payer],
        Message::new(&[i], Some(&payer.pubkey())),
        vm.latest_blockhash_for(layer),
    );
    let result = vm.send_transaction_to(layer, t);
    vm.expire_blockhash_for(layer);
    match result {
        Ok(meta) => {
            assert!(ok, "unexpected accepted {label}");
            println!("{layer:?} {label} {} CU", meta.compute_units_consumed);
        }
        Err(err) => {
            assert!(!ok, "{label} {:?}: {:?}", err.err, err.meta.logs);
            assert!(
                err.meta.logs.iter().any(|s| s.contains("failed")),
                "unexpected transport error: {err:?}"
            );
        }
    }
}
fn snapshot(vm: &MagicSVM, layer: TransactionTarget, address: Pubkey) -> Room {
    let raw = vm.get_account_for(layer, &address).unwrap();
    assert_eq!(raw.owner, ID);
    Room::try_deserialize(&mut &raw.data[..]).unwrap()
}
fn challenge(reverse: bool) {
    let mut vm = MagicSVM::new();
    vm.add_program_from_file(ID, std::env::var("ARENA_SO").unwrap())
        .unwrap();
    let host = Keypair::new();
    let peer = Keypair::new();
    let keeper = Keypair::new();
    for p in [&host, &peer, &keeper] {
        vm.airdrop(&p.pubkey(), 2_000_000_000).unwrap();
    }
    let id = if reverse { [23; 16] } else { [37; 16] };
    let (room, _) = Pubkey::find_program_address(&[PREFIX, &id], &ID);
    let magic_program = MagicProgram::id();
    let system_program = system_program::ID;
    let act = |p: &Keypair| a::Act {
        room,
        signer: p.pubkey(),
        magic_program,
    };
    let copy = |p: &Keypair| a::Place {
        room,
        signer: p.pubkey(),
        magic_program,
        session_token: None,
    };
    let order = |strategy| ix::CopyOrder {
        strategy,
        action_id: 17,
    };
    let (asset, _) = Pubkey::find_program_address(&[PRIZE, room.as_ref()], &ID);
    let core_program = pubkey!("CoREENxT6tW1HoK8ypY1SxRMZTcVPm7R94rH4PZNhX7d");
    let claim = |p: &Keypair| a::Claim {
        winner: p.pubkey(),
        room,
        asset,
        system_program,
        core_program,
        magic_program,
    };
    run(
        &mut vm,
        Base,
        &host,
        ix::Create {
            id,
            mode: 1,
            capacity: 2,
        },
        a::Create {
            host: host.pubkey(),
            room,
            system_program,
        },
        true,
    );
    assert_eq!(snapshot(&vm, Base, room).phase, 0);
    run(&mut vm, Base, &peer, ix::Join {}, act(&peer), false);
    run(
        &mut vm,
        Base,
        &host,
        ix::Delegate {},
        a::DelegateRoom {
            payer: host.pubkey(),
            room,
            system_program,
            owner_program: ID,
            delegation_program: DelegationProgram::id(),
            buffer_room: delegate_buffer_pda_from_delegated_account_and_owner_program(&room, &ID),
            delegation_record_room: delegation_record_pda_from_delegated_account(&room),
            delegation_metadata_room: delegation_metadata_pda_from_delegated_account(&room),
        },
        true,
    );
    assert_eq!(
        vm.get_account_for(Base, &room).unwrap().owner,
        DelegationProgram::id()
    );
    assert_eq!(snapshot(&vm, Er, room).phase, 1);
    run(&mut vm, Er, &peer, ix::Join {}, act(&peer), true);
    run(&mut vm, Er, &peer, ix::Join {}, act(&peer), true);
    assert_eq!(snapshot(&vm, Er, room).count, 2);
    run(&mut vm, Er, &keeper, ix::Join {}, act(&keeper), false);
    run(&mut vm, Er, &host, ix::Start {}, act(&host), false);
    for p in [&host, &peer] {
        run(&mut vm, Er, p, ix::Ready {}, act(p), true);
    }
    run(&mut vm, Er, &keeper, ix::Start {}, act(&keeper), true);
    run(&mut vm, Er, &keeper, order(1), copy(&keeper), false);
    run(&mut vm, Er, &host, order(9), copy(&host), false);
    let (first, second) = if reverse {
        (&peer, &host)
    } else {
        (&host, &peer)
    };
    run(&mut vm, Er, first, order(1), copy(first), true);
    run(&mut vm, Er, first, order(1), copy(first), true);
    run(&mut vm, Er, first, order(2), copy(first), false);
    run(&mut vm, Er, &keeper, ix::Settle {}, act(&keeper), false);
    run(&mut vm, Er, second, order(1), copy(second), true);
    run(&mut vm, Er, &keeper, ix::Settle {}, act(&keeper), true);
    let done = snapshot(&vm, Er, room);
    assert_eq!(done.winner, first.pubkey());
    assert_eq!(done.flash, 9);
    run(
        &mut vm,
        Er,
        &keeper,
        ix::Finalize {},
        a::Finalize {
            payer: keeper.pubkey(),
            room,
            magic_program,
            magic_context: MAGIC_CONTEXT_ID,
        },
        true,
    );
    let base = snapshot(&vm, Base, room);
    assert_eq!(base.seq, done.seq);
    assert_eq!(base.winner, first.pubkey());
    let win = if reverse { 1 } else { 0 };
    assert_eq!((base.seats[win].net, base.seats[1 - win].net), (50, -50));
    {
        // MagicSVM 0.3.1 retains the delegation metadata after undelegate, so
        // another base write in that instance would automatically re-delegate
        // the room. Load the exact returned account in a clean L1 instance.
        let committed = vm.get_account_for(Base, &room).unwrap();
        let mut vm = MagicSVM::new();
        vm.add_program_from_file(ID, std::env::var("ARENA_SO").unwrap()).unwrap();
        vm.set_account(room, committed).unwrap();
        for p in [&host,&peer] {vm.airdrop(&p.pubkey(),2_000_000_000).unwrap();}
        vm.add_program_from_file(core_program, std::env::var("CORE_SO").unwrap()).unwrap();
        run(&mut vm, Base, second, ix::Claim {}, claim(second), false);
        run(&mut vm, Base, first, ix::Claim {}, claim(first), true);
        assert_eq!(snapshot(&vm, Base, room).asset, asset);
        let minted = vm.get_account_for(Base, &asset).unwrap();
        assert_eq!(minted.owner, core_program);
        assert_eq!(&minted.data[1..33], first.pubkey().as_ref());
        run(&mut vm, Base, first, ix::Claim {}, claim(first), false);
    }
}
#[test]
fn rank8_then_rank9() {
    challenge(false);
}
#[test]
fn reversed_wallets() {
    challenge(true);
}
