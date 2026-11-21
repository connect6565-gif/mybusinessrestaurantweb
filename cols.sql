SET NOCOUNT ON; ;WITH t AS (SELECT AccountId, 1 AS Depth FROM Accounts WHERE AccountParentId IS NULL UNION ALL SELECT a.AccountId, t.Depth+1 FROM Accounts a JOIN t ON a.AccountParentId=t.AccountId) SELECT * INTO #d FROM t;
SELECT 'CostCenterAccounts.AccountId' col, COUNT(*) upper_level FROM [CostCenterAccounts] x JOIN #d d ON d.AccountId=x.[AccountId] WHERE d.Depth<4;
SELECT 'HrPayItems.AccountId' col, COUNT(*) upper_level FROM [HrPayItems] x JOIN #d d ON d.AccountId=x.[AccountId] WHERE d.Depth<4;
SELECT 'AssetCategories.AccumulatedAccountId' col, COUNT(*) upper_level FROM [AssetCategories] x JOIN #d d ON d.AccountId=x.[AccumulatedAccountId] WHERE d.Depth<4;
SELECT 'AssetCategories.AssetAccountId' col, COUNT(*) upper_level FROM [AssetCategories] x JOIN #d d ON d.AccountId=x.[AssetAccountId] WHERE d.Depth<4;
SELECT 'Assets.CreditAccountId' col, COUNT(*) upper_level FROM [Assets] x JOIN #d d ON d.AccountId=x.[CreditAccountId] WHERE d.Depth<4;
SELECT 'Assets.DisposalAccountId' col, COUNT(*) upper_level FROM [Assets] x JOIN #d d ON d.AccountId=x.[DisposalAccountId] WHERE d.Depth<4;
SELECT 'AssetCategories.ExpenseAccountId' col, COUNT(*) upper_level FROM [AssetCategories] x JOIN #d d ON d.AccountId=x.[ExpenseAccountId] WHERE d.Depth<4;