
export const DebutErrorCode = {
  Math: 6000,
  BadCurve: 6001,
  BadParams: 6002,
  BadSchedule: 6003,
  NotOpen: 6004,
  TradingClosed: 6005,
  NoMove: 6006,
  WrongSide: 6007,
  NotMinimum: 6008,
  CollateralAboveLimit: 6009,
  ZeroAmount: 6010,
  CannotUndo: 6011,
  BadSource: 6012,
  BadPool: 6013,
  BadOracle: 6014,
  StaleOracle: 6015,
  SourceLocked: 6016,
  EmptyPool: 6017,
  OutsideWindow: 6018,
  TooSoon: 6019,
  TooEarly: 6020,
  NotEnoughSamples: 6021,
  CanSettle: 6022,
  NotResolved: 6023,
  UnsupportedCollateral: 6024
};

export type DebutErrorName = keyof typeof DebutErrorCode;
