# 專案協作規則

1. 每次修改完皆開啟 chrome 遠端偵錯，自己試用新功能。發現不符合使用者指令的地方自動修正，修正好再 commit。
2. 每次變動皆須使用正體中文 Conventional Commits 撰寫 Commit 訊息；在 `main` 分支上提交後立即 `git push origin main` 觸發正式站部署；在 `exp/*` 或 `feat/*` 實驗／開發分支上提交後僅 `git push -u origin <branch>` 取得 Cloudflare Preview 預覽連結，絕不自動合併回 `main`，須等使用者明確指示「合併上線」後才以標準 Merge（`git merge --no-ff`）合併進 `main` 並推送，以完整保留分支內每筆 commit 歷史。
3. 絕不提交 `.env` 或任何金流／API 金鑰，僅維護 `.env.example`。
4. 所有開發進度同步倒序記錄於 `D:\Victor's brain\Metaverse\hd-metaverse-log.md`。
5. 絕對禁止修改使用者做的編輯！
