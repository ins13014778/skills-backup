# 学习通 mooc2 整页作业（doWork）参考

> 首次真实来源：2026-12-22，课程《自然语言处理》，班级「人工智能2班」，作业《人工智能2班作业》（345 题）。
> 本文件只记录 doWork 这条分支；章节测验/课后习题（api/work、font-cxsecret）见 `references/details.md`。

## 1. 入口 URL 与抓取链路

- 课程入口（从课程列表点进去）：
  `https://mooc1.chaoxing.com/mooc-ans/visit/stucoursemiddle?courseid=<courseId>&clazzid=<classId>&vc=1&cpi=<cpi>&ismooc2=1&v=2`
- 作业列表（页面内「作业」）：
  `https://mooc1.chaoxing.com/mooc2/work/list?courseId=<courseId>&classId=<classId>&cpi=<cpi>&ut=s&t=<timestamp>&stuenc=<stuenc>&enc=<enc>`
  - 每个作业是 `li[onclick="goTask(this);"]`，其 `onclick`/`data` 里带 task URL：
    `/mooc-ans/mooc2/work/task?...&workId=<workId>&answerId=0&enc=<enc>`
  - `task` 链接打开后会跳到 doWork；已完成的作业会跳 `prompt`/显示 `Completed Analysis`。
- 整页 doWork：
  `https://mooc1.chaoxing.com/mooc-ans/mooc2/work/dowork?courseId=<courseId>&classId=<classId>&cpi=<cpi>&workId=<workId>&answerId=0&standardEnc=<standardEnc>&enc=<enc>`
- 提交后的成绩页：`/mooc-ans/mooc2/work/prompt?...&answerId=<answerId>&enc=<enc>`，页面显示 `XX score`、`Submission Time`、`View details`（`onclick="viewWork()"`）。
- 详情页：
  `https://mooc1.chaoxing.com/mooc-ans/mooc2/work/view?courseId=<courseId>&classId=<classId>&cpi=<cpi>&workId=<workId>&answerId=<answerId>&enc=<enc>`
- 抓取脚本 `08_fetch_dowork.js`：`CX_WORK_LIST_URL` 可选；`CX_DOWORK_URL` 是 doWork URL；保存 `work.html`、`work.txt`、`meta.json`、`work_list.json`。若当前页不是 doWork（例如已跳 prompt/view）它会打印提示退出。
- 如果 `page.goto` 偶发 CDP 超时/chrome-error：先查 `~/.local/share/ego-lite/chromium.log`；必要时清理 `~/.local/share/ego-lite/chromium-profile/SingletonLock|SingletonCookie|SingletonSocket` 后重启，并在同一任务空间 `taskSpaces.useOrCreate(2)` 复用登录态。

## 2. doWork 页面 DOM 与字段

每题一个 `div.questionLi#question<qid>`，`typename`/题首文本 = 单选题 / 多选题 / 填空题 / 判断题。

| 题型 | 选项/输入 | 选中/写入方式 | 隐藏字段 |
|---|---|---|---|
| 单选题 | `div.answerBg` 内 `span.num_option[data="A/B/C/D"]` | `span.num_option.check_answer` | `input#answer<qid>` = 选中 data |
| 多选题 | `div.answerBg` 内 `span.num_option_dx[data="A/B/C/D"]`（**不是** `num_option`） | `span.num_option_dx.check_answer_dx` | `input#answer<qid>` = 选中 data 字母连写 |
| 判断题 | `div.answerBg` 内 `span.num_option[data="true/false"]`，显示 TRUE/FALSE | `span.num_option.check_answer` | `input#answer<qid>` = `true`/`false` |
| 填空题 | `input[name=tiankongsize<qid>]` 给空数；每空一个 UEditor `textarea[name=answerEditor<qid><i>]`（i 从 1 起） | `const ed=UE.getEditor('answerEditor'+qid+i); ed.setContent(text); ed.sync()` | 页面自己 sync 回 textarea |

- 每题还有 `input#answertype<qid>`；页面全局有隐藏 `#questionIds`、`name=answerwqbid`、`#userId`、`#enc`、`#standardEnc`、`#randomOptions=false`、`#submitForm`（含 action）。
- 题干/选项中有 LaTeX 图片：`img.ans-latex-moudle`，其 `data` 是 URL 编码的 `$...$`；`09_parse_dowork.py` 已解码为 `$latex$` 写入 dump。
- 多选 data 字母顺序可能被打乱：应优先按 `data==字母` 找，匹配不到再按显示文本匹配；提交前按 `#answer<qid>` 与 `check_answer_dx` 回读确认。
- 保存：`saveWork()` 会设置 `#questionIds`、`#pyFlag=1`，遍历 `syncAnswer()` 后 `saveAnswer()`；`saveWork` 异步，等待 `window.saveLock === false` 才算保存完成。**保存完后刷新 doWork 并回读每空非空**再进入下一步。
- 提交：`submitValidate()` → 请求校验后弹 `#workpop`（`#popcontent` 文本）→ 点 `#popok` → `submitCheckTimes()` → `submitWork()` → `confirmSubmitWork()` → 跳 `work/prompt`。
  - 若弹窗提示还有未完成题目（`unfinished`），说明有题未填/未识别，**不要点确认**。
- 实测统计（2026-12-22）：345 题 = 单选 148 / 多选 50 / 填空 49 / 判断 98；49 道填空共 89 个 UEditor 空。

## 3. 提交后锁定（硬约束）

第一次实际提交后页面显示 **93.1 score**（345 题里 24 题实际扣分；详情页文本比较得到 25 个候选，其中填空 207 写 `fileids()`/`raw()` 与标准 `fileids`/`raw` 文本不同但平台给满分 0.3）。**提交后无法重做/重交**，实测：

1. 再打开已提交 doWork（即使带 `answerId=<id>`）显示「作答状态异常！」；
2. `GET /mooc-ans/work/phone/redo?...&workAnswerId=<answerId>` 返回 `{"msg":"重做失败","status":0}`；
3. 用原表单字段 POST `/mooc-ans/work/addStudentWorkNewWeb?...` 返回 `{"msg":"已批阅作业，不允许重复提交！","status":false}`；
4. `work/view` 详情页没有重做/修改入口。

因此：**提交前必须自己完成核对**，不要指望提交后改答案；也不能向用户承诺自动重做。`saveWork` 只是保存草稿时不要误点 Submit。

## 4. 详情页（work/view）解析约定

- 每题 `div.questionLi#question<qid>`；文本开头 `N. (题型)`。
- 单选/多选/判断：`.mark_key` 内 `.stuAnswerContent`（My Answer）与 `.rightAnswerContent`（Correct Answer）。
- 填空：`.mark_answer` 内 `.stuAnswerContent` 与 `.rightAnswerContent`，每空一个 `(i)`（如 `(1) 规模性`）。
- 每题 `.totalScore` 给该题得分（`0.0`/`0.3` 等），`.qtAnalysis` 给 Answer analysis。
- 判断题详情页显示 `Right`/`Wrong`；提交前页面隐藏值才是 `true`/`false`，填报用 `true`=对、`false`=错。
- `12_parse_work_view.py` 输出 `dowork_view_parsed.json` 与 `dowork_wrong.md`（候选题按 score 升序）。**字符串比较只能作为疑错候选；是否扣分以 `.totalScore` 为准**（207 为反例）。
- 实测 2026-12-22：25 个候选中 207 得满分 0.3，其余 24 题被扣分（含多选/填空部分得分，如 155/160/187/222/224 各 0.1，209 得 0.1）；逐题 `.totalScore` 合计 92.80，而 prompt 页显示 **93.1 score**（差 0.3），官方总分以 prompt/成绩页为准，不要求与逐题求和完全一致。

## 5. 2026-12-22 真实错题样例（复习/核对可参考）

- 单选 103、114：标准均为 B（从属词指向支配词）。
- 多选 155、160、182、187、192、198：标准均 ABC。
- 填空：205→规模性；209→大规模/结构化/可机读；211→语种/时间/结构；219→词频/逆文档频率/文档总数/包含该词的文档数；221→链接到它的网页的数量和质量；222→SVD/EM/狄利克雷分布；223→`max_font_size=None`/`background_color='black'`；224→词表大小/1；243、247→三元组。
- 判断：268、271、273→对；303、314、321→错。
- 填空 219 题干带 3 张 LaTeX 公式图片，实际 4 个空；209 有用户答「规模性」只得 0.1，标准是「大规模/结构化/可机读」——解析/作答时必须按空位数和题干语境逐空核对。
- 207 答案 `fileids()`/`raw()` 与标准 `fileids`/`raw` 不同但给满分 0.3（同义/写法容忍）。

## 6. 提交前核对清单

1. `09_parse_dowork.py` 解析出全部题目，核对题型计数与空数；没有漏题、没有 `?` 空 UEditor。
2. 每题作答后，`10_fill_dowork_answers.js` 默认 save + reload verify，确认 `missing` 为空。
3. 人工/模型通读 `dowork_dump.txt` 中答案（尤其多选字母组合、填空 `(1)(2)...` 逐空、判断题 `true/false` 映射），重点检查题型为多选是否漏选、题干是否含公式图。
4. 确认无误后才设 `CX_DOWORK_SUBMIT=1` 运行 `10_fill_dowork_answers.js`；随后 `11_fetch_work_view.js` → `12_parse_work_view.py` 记录得分与候错题。