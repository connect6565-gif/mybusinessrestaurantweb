// A level of the chart of accounts (api/AccountLevels). levelId = the level number (1, 2, ...).
export interface AccountLevelItem {
  levelId: number;
  levelName: string;
  codeLength: number;        // digits this level adds to its parent's code
  totalCodeLength: number;   // digits of a full code on this level
  accountCount: number;      // accounts on this level
  usedAccountCount: number;  // of them: on vouchers, linked to suppliers / locations / cost centers, or with a balance
}
