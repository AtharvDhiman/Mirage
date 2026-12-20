// SPDX-License-Identifier: UNLICENSED
pragma solidity 0.8.30;

// This is Mirage's internal normalized boundary. It is not an EL1Read ABI.
interface ISpotBook {
    struct Level { uint64 price; uint64 size; }
    struct Book {
        bytes32 market;
        uint16 adapterVersion;
        uint8 priceDecimals;
        uint8 sizeDecimals;
        uint64 sourceBlock;
        uint32 stamp;
        bool asksComplete;
        bool bidsComplete;
        Level[] asks;
        Level[] bids;
    }
    function snapshot() external view returns (Book memory);
}

abstract contract RegistryCore {
    uint16 public constant VERSION = 1;
    bytes32 public constant MODEL = keccak256("mirage.queue.v1");
    address public immutable adapter;
    bytes32 public immutable market;
    bytes32 public immutable config;
    uint8 public immutable priceDecimals;
    uint8 public immutable sizeDecimals;
    uint16 public immutable adapterVersion;

    struct Policy {
        uint64 nonce;
        bytes32 strategy;
        bytes32 market;
        uint64 referencePrice;
        uint64 lot;
        uint64 cap;
        uint32 entryAt;
        uint32 exitAt;
        uint32 window;
        uint32 maxAge;
        uint16 feeBps;
        uint16 maxN;
    }
    enum Phase { Unregistered, Scheduled, EntryWindow, MissedEntry, WaitingForExit, ExitWindow, MissedExit, Captured }
    enum Reason { RequestedMet, CapExceeded, Exhausted, UnknownDepth }
    struct Decision {
        uint80 units;
        uint16 accepted;
        bool complete;
        Reason reason;
    }
    struct Capture {
        bytes32 digest;
        uint64 sourceBlock;
        uint32 stamp;
        uint32 observedAt;
        uint32 lag;
        Decision result;
    }
    struct Round {
        address issuer;
        Policy policy;
        Capture entry;
        Capture exit;
        uint16 closedLowerBound;
    }
    mapping(bytes32 => Round) private rounds;
    mapping(address => mapping(uint64 => bool)) private used;
    event Registered(bytes32 indexed id, address indexed issuer, bytes32 config, Policy policy);
    event Captured(bytes32 indexed id, uint8 indexed phase, bytes canonicalBook, Capture observation, uint16 closedLowerBound);
    error WrongNetwork();
    error NoNativeConfiguration();
    error InvalidMarket();
    error InvalidPolicy();
    error LateCommitment();
    error DuplicateNonce();
    error WrongPhase();
    error EmptyRead();
    error FailedRead();
    error MalformedBook();
    error UnsupportedUnits();
    error InvalidTime();
    error InvalidSequence();
    error Stale();

    constructor(address source, bytes32 spot, uint8 priceScale, uint8 sizeScale, uint16 version) {
        if (source == address(0) || spot == bytes32(0)) revert InvalidMarket();
        if (priceScale > 18 || sizeScale > 18 || version == 0) revert UnsupportedUnits();
        adapter = source;
        market = spot;
        priceDecimals = priceScale;
        sizeDecimals = sizeScale;
        adapterVersion = version;
        config = keccak256(abi.encode("mirage.source.v1", block.chainid, source, spot, priceScale, sizeScale, version));
    }

    function round(bytes32 id) external view returns (Round memory) { return rounds[id]; }

    function registerSignal(Policy calldata p) external returns (bytes32 id) {
        if (p.market != market) revert InvalidMarket();
        if (p.entryAt <= block.timestamp) revert LateCommitment();
        if (used[msg.sender][p.nonce]) revert DuplicateNonce();
        if (p.strategy == 0 || p.referencePrice == 0 || p.lot == 0 || p.cap == 0 ||
            p.window == 0 || p.window > 86400 || p.maxAge == 0 || p.maxAge > 86400 ||
            p.feeBps > 10000 || p.maxN == 0 || p.maxN > 10000 ||
            uint256(p.entryAt) + p.window > p.exitAt || uint256(p.exitAt) + p.window > type(uint32).max)
            revert InvalidPolicy();
        id = keccak256(abi.encode("mirage.signal.v1", block.chainid, address(this), msg.sender, MODEL, config, p));
        used[msg.sender][p.nonce] = true;
        Round storage r = rounds[id];
        r.issuer = msg.sender;
        r.policy = p;
        emit Registered(id, msg.sender, config, p);
    }

    function status(bytes32 id) public view returns (Phase) {
        Round storage r = rounds[id];
        if (r.issuer == address(0)) return Phase.Unregistered;
        Policy storage p = r.policy;
        if (r.entry.sourceBlock == 0) {
            if (block.timestamp < p.entryAt) return Phase.Scheduled;
            if (block.timestamp < p.entryAt + p.window) return Phase.EntryWindow;
            return Phase.MissedEntry;
        }
        if (r.exit.sourceBlock != 0) return Phase.Captured;
        if (block.timestamp < p.exitAt) return Phase.WaitingForExit;
        if (block.timestamp < p.exitAt + p.window) return Phase.ExitWindow;
        return Phase.MissedExit;
    }

    function captureEntry(bytes32 id) external {
        if (status(id) != Phase.EntryWindow) revert WrongPhase();
        _capture(id, true);
    }

    function captureExit(bytes32 id) external {
        if (status(id) != Phase.ExitWindow) revert WrongPhase();
        _capture(id, false);
    }

    function _capture(bytes32 id, bool entry) private {
        Round storage r = rounds[id];
        Policy storage p = r.policy;
        ISpotBook.Book memory book = _read(p.maxAge);
        uint32 start = entry ? p.entryAt : p.exitAt;
        if (book.stamp < start || book.stamp >= start + p.window) revert InvalidTime();
        if (!entry && book.sourceBlock <= r.entry.sourceBlock) revert InvalidSequence();
        uint8 phase = entry ? 1 : 2;
        bytes memory data = abi.encode(book);
        bytes32 digest = keccak256(abi.encode("mirage.capture.v1", block.chainid, address(this), config, id, phase, data));
        Decision memory result = entry
            ? _count(book.asks, book.asksComplete, p.cap, p.lot, p.maxN)
            : _count(book.bids, book.bidsComplete, type(uint64).max, p.lot, p.maxN);
        Capture memory c = Capture(digest, book.sourceBlock, book.stamp, uint32(block.timestamp),
                                   uint32(block.timestamp) - start, result);
        if (entry) r.entry = c;
        else {
            r.exit = c;
            uint16 entered = r.entry.result.accepted;
            r.closedLowerBound = result.accepted < entered ? result.accepted : entered;
        }
        emit Captured(id, phase, data, c, r.closedLowerBound);
    }

    function preview(uint64 low, uint64 high, uint64 lot, uint16 n, uint32 maxAge)
        external view returns (ISpotBook.Book memory book, Decision memory a, Decision memory b)
    {
        if (low == 0 || high < low || lot == 0 || n == 0 || n > 10000 || maxAge == 0 || maxAge > 86400)
            revert InvalidPolicy();
        book = _read(maxAge);
        a = _count(book.asks, book.asksComplete, low, lot, n);
        b = _count(book.asks, book.asksComplete, high, lot, n);
    }

    function _count(ISpotBook.Level[] memory levels, bool complete, uint64 cap, uint64 lot, uint16 n)
        private pure returns (Decision memory d)
    {
        bool crossed;
        for (uint256 i; i < levels.length; ++i) {
            if (levels[i].price > cap) { crossed = true; break; }
            d.units += levels[i].size;
        }
        uint80 proven = d.units / lot;
        d.accepted = proven >= n ? n : uint16(proven);
        d.complete = proven >= n || crossed || complete;
        d.reason = proven >= n ? Reason.RequestedMet : crossed ? Reason.CapExceeded :
            complete ? Reason.Exhausted : Reason.UnknownDepth;
    }

    function _read(uint32 maxAge) private view returns (ISpotBook.Book memory b) {
        (bool success, bytes memory raw) = adapter.staticcall(abi.encodeCall(ISpotBook.snapshot, ()));
        if (!success) revert FailedRead();
        if (raw.length == 0) revert EmptyRead();
        if (raw.length > 2464 || raw.length < 416 || raw.length % 32 != 0) revert MalformedBook();
        try this.decode(raw) returns (ISpotBook.Book memory decoded) { b = decoded; }
        catch { revert MalformedBook(); }
        if (keccak256(raw) != keccak256(abi.encode(b))) revert MalformedBook();
        if (b.market != market) revert InvalidMarket();
        if (b.adapterVersion != adapterVersion || b.priceDecimals != priceDecimals || b.sizeDecimals != sizeDecimals)
            revert UnsupportedUnits();
        if (b.sourceBlock == 0) revert InvalidSequence();
        if (b.stamp == 0 || b.stamp > block.timestamp) revert InvalidTime();
        if (block.timestamp - b.stamp > maxAge) revert Stale();
        _validate(b.asks, true, b.asksComplete);
        _validate(b.bids, false, b.bidsComplete);
        if (b.asks.length > 0 && b.bids.length > 0 && b.asks[0].price <= b.bids[0].price)
            revert MalformedBook();
    }

    function decode(bytes calldata raw) external pure returns (ISpotBook.Book memory) {
        return abi.decode(raw, (ISpotBook.Book));
    }

    function _validate(ISpotBook.Level[] memory side, bool ask, bool complete) private pure {
        if (side.length > 16 || (side.length == 0 && !complete)) revert MalformedBook();
        uint80 merged;
        for (uint256 i; i < side.length; ++i) {
            if (side[i].size == 0 || side[i].price == 0) revert MalformedBook();
            if (i > 0 && (ask ? side[i].price < side[i-1].price : side[i].price > side[i-1].price))
                revert MalformedBook();
            merged = i > 0 && side[i].price == side[i-1].price ? merged + side[i].size : side[i].size;
            if (merged > type(uint64).max) revert MalformedBook();
        }
    }
}

// Keep this gate closed until the testnet source and its exact units are reviewed.
// No arbitrary source supplied by a deployer can serve as the live adapter.
contract MirageRegistry is RegistryCore {
    // Intentionally empty and without a setter. Populate from reviewed literals
    // in a subsequent source revision only, before approving deployment.
    mapping(bytes32 => bool) private reviewed;

    constructor(address source, bytes32 spot, uint8 priceScale, uint8 sizeScale, uint16 version)
        RegistryCore(source, spot, priceScale, sizeScale, version) {
        if (block.chainid != 99801) revert WrongNetwork();
        if (!reviewed[config]) revert NoNativeConfiguration();
    }
}
