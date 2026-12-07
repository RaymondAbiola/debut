// Generated from idl/debut.json by scripts/idl.sh; test/idl.test.ts checks it stays in sync.

export interface DebutErrorInfo {
  code: number;
  name: string;
  msg: string;
}

export const DEBUT_ERRORS: DebutErrorInfo[] = [
  { code: 6000, name: "Math", msg: "math overflow or out of domain" },
  { code: 6001, name: "BadCurve", msg: "curve parameters are out of range" },
  { code: 6002, name: "BadParams", msg: "market parameters are out of range" },
  { code: 6003, name: "BadSchedule", msg: "schedule is inconsistent or already past" },
  { code: 6004, name: "NotOpen", msg: "market is not open" },
  { code: 6005, name: "TradingClosed", msg: "trading has closed" },
  { code: 6006, name: "NoMove", msg: "trade does not move the curve" },
  { code: 6007, name: "WrongSide", msg: "claimed minimum is on the wrong side of the current mean" },
  { code: 6008, name: "NotMinimum", msg: "claimed point does not bracket the minimum" },
  { code: 6009, name: "CollateralAboveLimit", msg: "collateral is above the caller's limit" },
  { code: 6010, name: "ZeroAmount", msg: "amount must be positive" },
  { code: 6011, name: "CannotUndo", msg: "only the latest untouched trade can be undone" },
  { code: 6012, name: "BadSource", msg: "price source accounts do not match" },
  { code: 6013, name: "BadPool", msg: "not a readable Raydium CPMM pool or observation" },
  { code: 6014, name: "BadOracle", msg: "SOL/USD price is missing, unverified or too uncertain" },
  { code: 6015, name: "StaleOracle", msg: "SOL/USD price is too old" },
  { code: 6016, name: "SourceLocked", msg: "price source can no longer be set" },
  { code: 6017, name: "EmptyPool", msg: "pool has no reserves" },
  { code: 6018, name: "OutsideWindow", msg: "outside the observation window" },
  { code: 6019, name: "TooSoon", msg: "observations are too close together" },
  { code: 6020, name: "TooEarly", msg: "too early" },
  { code: 6021, name: "NotEnoughSamples", msg: "not enough observations to settle" },
  { code: 6022, name: "CanSettle", msg: "market has enough observations and must be settled instead" },
  { code: 6023, name: "NotResolved", msg: "market has not been settled or voided yet" },
  { code: 6024, name: "UnsupportedCollateral", msg: "collateral must be a classic SPL token mint" },
];

/** Looks up a program error by code, or finds it in a log line or error message. */
export function debutError(codeOrText: number | string): DebutErrorInfo | undefined {
  if (typeof codeOrText === "number") return DEBUT_ERRORS.find((e) => e.code === codeOrText);
  const m = codeOrText.match(/Error Number: (\d+)|custom program error: 0x([0-9a-f]+)/i);
  if (!m) return undefined;
  return debutError(m[1] ? Number(m[1]) : parseInt(m[2], 16));
}
