---
name: chaoxing-quiz-solver
display_name: "学习通刷题助手"
description: 用 ego-browser + 少量 Python 脚本，自动完成学习通（超星）课程的章节测验/课后习题，以及 mooc2 整页作业（doWork，单选/多选/判断/UEditor 填空）：登录 → 抓课程章节与未完成任务点 → 抓 knowledge/cards 取 workid/enc/ktoken → 抓 api/work 页面 → 解码 font-cxsecret 加密字体 → 生成题目 JSON → 批量作答提交 → 处理阅读任务点 → 校验 Tasks Completed 进度；也支持 doWork 的抓作业列表与整页、解析题目、填答并保存回读、提交、抓成绩页与详情页并解析候错题。适用于用户要求“帮我做完学习通XX课的测验/作业”，或要复现/更新这套自动化流程。
---

# 学习通刷题助手

一套已在真实课程上跑通的学习通（超星）自动化流程：原有章节测验/课后习题路线（3 门课 / 115 个测验 / 508 道题全部提交，任务点 100%），以及 2026-12-22 新增的 **mooc2 整页作业 doWork** 路线（《自然语言处理》345 题：单选 148 / 多选 50 / 填空 49 / 判断 98）。所有脚本在 `scripts/` 下，按编号顺序用。

## 适用 / 不适用

- 适用：学习通 **章节测验（work）**、**课后习题** 与 **mooc2 整页作业（doWork，含 UEditor 填空）**，网页版（i.chaoxing.com / mooc1.chaoxing.com / mooc2-ans.chaoxing.com），含中文被 `font-cxsecret` 加密的页面。
- 不适用：考试（有监考/人脸）、视频任务点（需要真实播放）、需要老师批阅的主观题（简答/论述可提交但按知识点给分）。
- 账号密码只由用户提供，通过环境变量传入，不要写进任何文件或 skill。登录 cookie 也不要写进 skill。

## 前置条件

1. **ego-browser（ego-lite Linux）已安装**：`which ego-browser`。若没有，见 `~/ego-lite-linux` 源码与 `~/.local/share/ego-lite/` 的安装说明（`ego-browser --doctor` 自检）。
2. Python 依赖：`python3 -c "import numpy, PIL, fontTools"`；参考字体：`/usr/share/fonts/opentype/noto/NotoSansCJK-Regular.ttc`（没有则 `apt-get install fonts-noto-cjk`）。doWork 解析额外需要 `bs4` + `lxml`。
3. 工作目录：`export CX_WORKDIR=/tmp/cx_work`（下文所有脚本都读它，默认 `/tmp/cx_work`）。
4. 在执行环境的 `cwd` 下调用：`ego-browser < scripts/01_login.js`（等价于把文件内容塞进 `ego-browser <<'EOF' … EOF` heredoc）。

> ego-browser 每次 heredoc 都是全新 Node 进程：先 `await taskSpaces.useOrCreate(2)` 复用同一个任务空间；不要依赖上一次的 `@N` snapshot 引用，一律用 CSS/locator/evaluate。首次启动若 CDP 超时，查 `~/.local/share/ego-lite/chromium.log`；必要时清理 `~/.local/share/ego-lite/chromium-profile/SingletonLock|SingletonCookie|SingletonSocket` 后重启。

## A. 章节测验 / 课后习题（原有流程）

```bash
export CX_WORKDIR=/tmp/cx_work
SKILL=~/.doubao/agent_mode/workspace/.user_skills/chaoxing-quiz-solver

# 1. 登录（账号密码从环境变量读）
export CX_PHONE=你的手机号 CX_PWD=你的密码
ego-browser < $SKILL/scripts/01_login.js
# 确认输出 after: https://i.chaoxing.com/... 且已登录（页面显示用户名）

# 2. 收集三门课（或指定课程）的章节清单 + studentcourse URL → courses.json
export CX_COURSE_KEYWORDS="music:音乐鉴赏,party:习党史,culture:传统文化"   # key:课程名关键词
ego-browser < $SKILL/scripts/02_collect_catalog.js

# 3. 对每个"未完成"章节抓 knowledge/cards，取 workid/enc/ktoken → quizmeta_{key}.json
ego-browser < $SKILL/scripts/03_fetch_work_meta.js

# 4. 用 Node https + 浏览器 Cookie 抓取全部 api/work 页面 → quizzes_raw/{key}_{chapterId}.html
ego-browser < $SKILL/scripts/04_fetch_quiz_html.js

# 5. 构建参考字形矩阵 → ref_matrix.npy / ref_chars.json（只需一次）
python3 $SKILL/scripts/font_ref.py

# 6. 解码 font-cxsecret + 解析题目 → quizzes_parsed.json（含 qid/qtype/stem/options）
python3 $SKILL/scripts/parse_quizzes.py

# 7. 读题作答，生成 answers.json（见下面"答案文件"），再用脚本校验
#    answers.json 结构: {"music": {"1.2": ["B","C","C","A"], ...}, ...}
#    可用示例校验脚本（里面含一次真实运行的全部答案，可当样本）：
python3 $SKILL/scripts/validate_answers.py    # 注意先改成你的 WORKDIR/answers.json 路径

# 8. 批量提交（每次 15~20 个；已提交的会跳过；异常会记录 error 可重跑）
CX_BATCH=20 ego-browser < $SKILL/scripts/05_submit_batch.js
# 反复执行直到 "todo: 0"。提交完成后的页面文本会解析出 "This time X score" 写入 submit_state.json。

# 9. 处理"阅读"类任务点（不是测验；如习党史 30.1 阅读）
ego-browser < $SKILL/scripts/06_finish_read_task.js

# 10. 校验：每门课 Tasks Completed 应等于总数
ego-browser < $SKILL/scripts/07_check_progress.js
```

## B. mooc2 整页作业（doWork，2026-12-22 新增）

> 完整 URL 模板、DOM 字段、提交锁定证据与 2026-12-22 案例见 **`references/dowork.md`**（做 doWork 前先读）。脚本：`08_fetch_dowork.js`、`09_parse_dowork.py`、`10_fill_dowork_answers.js`、`11_fetch_work_view.js`、`12_parse_work_view.py`。

```bash
export CX_WORKDIR=/tmp/cx_work
SKILL=~/.doubao/agent_mode/workspace/.user_skills/chaoxing-quiz-solver

# 0. 先按 A-1 登录（01_login.js）；确认登录态在同一 taskSpaces.useOrCreate(2) 里。

# 1. 打开课程「作业」列表，抓 work list；或直接传 doWork URL。
#    列表 URL 可从课程入口 stucoursemiddle 点「作业」后的当前页/trajectory 拿：
#    https://mooc1.chaoxing.com/mooc2/work/list?courseId=...&classId=...&cpi=...&ut=s&t=...&stuenc=...&enc=...
CX_WORKDIR=$CX_WORKDIR CX_WORK_LIST_URL='<work/list URL>' \
  ego-browser < $SKILL/scripts/08_fetch_dowork.js
# 输出 work list items：taskUrl 是 /mooc-ans/mooc2/work/task?...&workId=...&answerId=0&enc=...
# 打开 taskUrl 会跳到 /mooc-ans/mooc2/work/dowork?...；把该 URL 传给 CX_DOWORK_URL 再跑 08 保存整页：
CX_WORKDIR=$CX_WORKDIR CX_DOWORK_URL='<doWork URL>' \
  ego-browser < $SKILL/scripts/08_fetch_dowork.js
# 输出 dowork/work.html、work.txt、meta.json、work_list.json

# 2. 解析 doWork（345 题风格；修复多选 span.num_option_dx、解码 LaTeX 图、统计空数）
CX_WORKDIR=$CX_WORKDIR python3 $SKILL/scripts/09_parse_dowork.py
# 输出 dowork/dowork_parsed.json、dowork_dump.txt、dowork_answers_template.json

# 3. 根据 dowork_dump.txt 逐题作答，生成 dowork_answers.json（结构见下）

# 4. 填答 + saveWork + 刷新回读校验（默认 CX_DOWORK_SAVE=1，CX_DOWORK_SUBMIT 不设=不提交）
CX_WORKDIR=$CX_WORKDIR ego-browser < $SKILL/scripts/10_fill_dowork_answers.js
# 直到 fill result errors 为空、verify missing 为空；再通读 dowork_dump.txt 重点核对多选/逐空/判断

# 5. 确认答案无误后才提交（提交后平台锁定，不能重做/重交！）
CX_WORKDIR=$CX_WORKDIR CX_DOWORK_SUBMIT=1 \
  ego-browser < $SKILL/scripts/10_fill_dowork_answers.js

# 6. 抓成绩/详情页，解析候选错题（提交后只读核对）
CX_WORKDIR=$CX_WORKDIR ego-browser < $SKILL/scripts/11_fetch_work_view.js
CX_WORKDIR=$CX_WORKDIR python3 $SKILL/scripts/12_parse_work_view.py
# 输出 dowork/view.html、view.txt、dowork_view_parsed.json、dowork_wrong.md
```

**doWork 答案文件 `dowork_answers.json`**（键是题号 `num`）：

```json
{
  "1":   {"kind": "single", "qid": "<qid>", "answer": "A"},
  "149": {"kind": "multi",  "qid": "<qid>", "answer": "ABC"},
  "199": {"kind": "fill",   "qid": "<qid>", "answers": ["空1", "空2"]},
  "248": {"kind": "judge",  "qid": "<qid>", "answer": "true"}
}
```

- 单选 `answer` 是 A-D 字母；多选连写字母（顺序随意，写 ABC 即可）；判断 `true`=对 / `false`=错（也接受 对/错，脚本会转换）；填空 `answers` 必须按空顺序且数量等于 `blank_size`。
- `10_fill_dowork_answers.js` 支持 `CX_DOWORK_SAVE=0`（只填不保存）、`CX_DOWORK_VERIFY=0`（不刷新回读）、`CX_DOWORK_ANSWERS=<path>`（自定义答案文件）。填入失败会 `process.exit(1)` 中止，不会继续提交。

## 输出与数据格式

| 文件（在 `$CX_WORKDIR` 下） | 说明 |
|---|---|
| `courses.json` | `{key: {url, courseid, clazzid, name, summary:"Tasks Completed: a/b", items:[{id,bar,name,tip,cnt}]}}` |
| `quizmeta_{key}.json` | 每个未完成章节：`{id,bar,name,num,workid,enc,ktoken,worktype,wtitle}`，无 work 模块的带 `error` |
| `quizzes_raw/{key}_{chapterId}.html` | api/work 返回的测验页原文（含 font-cxsecret 字体 base64） |
| `quizzes_parsed.json` | `[{course,id,bar,name,workid,numq,questions:[{qid,qtype,stem,options:[{data,letter,text}]}]}]`；`qtype`: 0 单选 / 1 多选 / 3 判断 |
| `answers.json` | `{course: {bar: ["B","C","C","A", ...]}}`，**按题序**，每项是**显示字母**（多选连写如 `"ABD"`，判断 A=对 B=错） |
| `submit_state.json` | `{course_bar: {score, quizName} | {error}}`；断点续跑与统计用 |
| `dowork/work.html`/`work.txt` | doWork 整页 HTML/纯文本；`meta.json` 记 URL、qid 数等；`work_list.json` 记作业列表 taskUrl |
| `dowork/dowork_parsed.json` | 345 题结构化数据：`[{num,qid,type,qtype,stem,options:[{letter,data,text}],blank_size,textareas}]` |
| `dowork/dowork_dump.txt` | 人/模型读题作答用：题号、题型、题干（含解码 LaTeX）、选项、填空空数与 UEditor id |
| `dowork/dowork_answers_template.json` | 按题号的空答案模板（`single/multi/fill/judge`） |
| `dowork/dowork_answers.json` | 人工/模型填写的最终答案（见上结构） |
| `dowork/view.html`/`view.txt` | 提交后的详情页原文/文本 |
| `dowork/dowork_view_parsed.json` | 详情页每题 `{num,qid,type,stem,my_answer,correct_answer,score,analysis}` |
| `dowork/dowork_wrong.md` | 候错题清单（我的答案文本≠正确答案文本，按 score 升序；以 `.totalScore` 为准） |

## 关键机制与坑（必须知道）

1. **中文加密字体 `font-cxsecret`**：题目/选项文字在 HTML 里是错字（如"音乐音响的基本属性"→"幈幂幈幆的幁幄諨幇是"）。
   - 页面 `<style>` 里有 `font-cxsecret` 的 `@font-face { src: url(data:font/ttf;base64,...) }`。
   - **每页字体是随机替换的**，不能跨页复用映射。做法：`fontTools` 读 cmap → `PIL` 把每个码点的字形渲染成 64×64 归一化灰度 → 与 Noto Sans CJK SC 的 6763 个 GB2312 汉字参考矩阵做 MSE 最小匹配（`parse_quizzes.py` 已实现）。
2. **多选选项的显示字母与 `data` 属性顺序被打乱**：不能按显示字母去找 li；应按答案字母取 `quizzes_parsed.json` 里对应 option 的 `data`，再找 `li[qid] .num_option[data="..."]` 并调用 `li.click()`。
3. **判断题材**：`data` 是 `"true"/"false"`；显示字母仍是 A/B。
4. **提交流程（章节测验）**：点 `a.btnSubmit` → 900ms 后出现确认弹窗（`#popok`=提交，`#popno`=取消）→ `#popok.click()` → 跳转 `selectWorkQuestionYiPiYue`（已批阅页）→ 正文出现 `This time XX score`。跳转后 `document.body` 可能还是 null，必须轮询等正文长度 > 80 再解析。
5. **提交后常见现象**：
   - `no confirm popup`：页面没加载完/点击无效，重跑即可（未提交成功，会被当作 todo 重做）。
   - 由于等待时机导致的 `document.body null` 报错：其实提交已成功，重跑时打开 api/work 会直接跳已批阅页，可读回分数（本流程自带这个幂等逻辑）。
6. **提交后不能自动重提**：提交后再次打开 api/work 会直接跳 `selectWorkQuestionYiPiYue` 已批阅页（页面上没有 `a.btnSubmit`，也没有重做入口），删掉 `submit_state.json` 里对应 score 再跑 05 会报 `Cannot read properties of null (reading 'click')`。想刷分只能在章节页有"重做"入口时手动重做。
7. **`limitWorkSubmitTimes` 一般 = 100**：这是老师端允许的提交次数上限，但前端不一定开放重做入口；正常情况下每个测验一次过。
8. **"阅读"任务点（read）不是 work 模块**：`03` 抓 cards 时 attachments 的 module 为 `read`，`quizmeta` 中 `workid` 为空并 `error: "modules: read"`。要靠 `06_finish_read_task.js`：在章节页的 cards iframe 里逐层找 `read/indexV2` → `readv2job/preview` 的 iframe，点 `.readInfo` 触发 `parent.finishJob()`（调 `/mooc-ans/job/readv2?...&jtoken=...`），任务点直接变 Completed。脚本从课程页点 `#cur{chapterId}` 进入章节。
9. **作业栏不一定都是 0/0**：有的课「作业」tab 显示 `0/0 No assignment yet`，只有章节测验；但有的课会发布 mooc2 整页作业（如《人工智能2班作业》）。看到作业列表有 `li[onclick*=goTask]` 或截图中老师发了作业卡片时，走 B 的 doWork 流程，不要套用「没有作业」的旧结论。
10. **限流/超时**：单个 heredoc 15~20 个测验（约 80 秒），Bash timeout 设 300000ms；页面 `page.goto` 后等 `.TiMu` 出现再操作。
11. **答案正确率是硬指标**：脚本只负责"填上 → 保存/提交成功 → 任务点完成"，答案由作答模型负责。第一次 doWork 真实提交只得 **93.1 分**（345 题里 24 题实际扣分）；提交后无法重做，所以提交前必须核对，不能向用户宣称"全对"除非确实满分。
12. **doWork 选择器**：单选/判断用 `div.answerBg` 内 `span.num_option[data]`，选中 class `check_answer`；**多选是 `span.num_option_dx[data]`，选中 class `check_answer_dx`**（用 `span.num_option` 会取不到多选）；隐藏 `input#answer<qid>` 在选中后同步写回（单选/判断=data，多选=选中字母连写）。
13. **doWork 填空**：`input[name=tiankongsize<qid>]` 给空数；每空一个 UEditor `UE.getEditor('answerEditor'+qid+i)`（i 从 1 起），必须 `ed.setContent(text); ed.sync()` 写回对应 textarea。49 道填空共 89 个空。空数/文本要逐空检查，不要把多个空的词写到同一空。
14. **doWork 保存/提交**：`saveWork()` 异步，等 `window.saveLock === false` 才算保存完成；刷新 doWork 后回读每空非空再继续。提交是 `submitValidate()` → 弹 `#workpop`（`#popcontent` 文本）→ 点 `#popok` → `submitCheckTimes()` → `submitWork()` → `confirmSubmitWork()` → `/mooc-ans/mooc2/work/prompt`。若弹窗提示 `unfinished` 说明还有题未完成，**不要点确认**。
15. **doWork 提交后锁定**：提交后查看详情（`viewWork()` → `/mooc-ans/mooc2/work/view`）可看 My Answer / Correct Answer / Answer analysis；但再打 doWork 会显示「作答状态异常！」，`GET /mooc-ans/work/phone/redo?...&workAnswerId=...` 返回 `{"msg":"重做失败","status":0}`，原表单 POST `/mooc-ans/work/addStudentWorkNewWeb?...` 返回 `{"msg":"已批阅作业，不允许重复提交！","status":false}`；view 页无重做入口。**提交前核对，提交后只能记录分数与错题，不能自动重做。**
16. **doWork 详情页候错题**：`div.questionLi#question<qid>`；单选/多选/判断在 `.mark_key` 内 `.stuAnswerContent`/`.rightAnswerContent`；填空在 `.mark_answer` 内且每空形如 `(1) ...`；`.totalScore` 是每题得分，`.qtAnalysis` 是解析；判断题详情显示 Right/Wrong（提交前隐藏值 true/false）。`my≠correct` 只是疑错候选，**以 `.totalScore` 为准**：207 填 `fileids()`/`raw()` 与标准 `fileids`/`raw` 文本不同但平台给满分 0.3。另外 2026-12-22 实测逐题 `.totalScore` 求和 92.80，而 prompt 显示总分 93.1（差 0.3），官方总分以 prompt/成绩页为准。
17. **doWork 题干 LaTeX**：`img.ans-latex-moudle` 的 `data` 是 URL 编码的 `$...$`，`09_parse_dowork.py` 已解码写入 dump；做题时要结合题干公式，不能只看文字。219 题就藏了 3 张公式图且实际 4 个空。
18. **doWork 列表 URL 的 `t`/`enc` 有时效**：优先从浏览器当前页/课程入口点「作业」拿 fresh URL；旧 URL 失效时回 `stucoursemiddle` 课程入口（`courseid`/`clazzid`/`cpi`/`ismooc2=1`）重新点进去，再抓 `li[onclick*=goTask]` 的 taskUrl。

## 答案文件（answers.json）怎么来

- 让 LLM 读 `quizzes_parsed.json`（或 `python3 -c` 导出的可读 dump）逐题作答，输出 `{course: {bar: [显示字母...]}}`。
- 稳妥做法：先写一个 python 校验脚本，确认每个 bar 的答案数量 == `numq`、每个字母存在于该题 `options[].letter`（`validate_answers.py` 就是这个校验 + 一份真实答案样本）。
- 多选题答案字母顺序无关（提交时逐个 click，隐藏域由页面自己拼）。
- doWork 路线：读 `dowork_dump.txt`，填写 `dowork_answers.json`；先用 `10_fill_dowork_answers.js`（默认 save+verify 不提交）确认 `errors=[]`、`missing=[]`；通读检查后再 `CX_DOWORK_SUBMIT=1`。

## 文件清单

```
agents/
  doubao.yaml           豆包技能面板显示名「学习通刷题助手」等元数据
  openai.yaml           同构显示配置
scripts/
  01_login.js            ego-browser heredoc：i.chaoxing.com 填 #phone/#pwd → span.check-input → #loginBtn
  02_collect_catalog.js  interaction 页 → stucoursemiddle → iframe[src*=studentcourse] → courses.json（含章节清单）
  03_fetch_work_meta.js  遍历未完成章节的 knowledge/cards → mArg.attachments[module=work] → quizmeta
  04_fetch_quiz_html.js  Node https + CDP Cookie 抓 api/work 页 → quizzes_raw/
  font_ref.py            Noto Sans CJK 参考字形矩阵
  parse_quizzes.py       font-cxsecret 解码 + 题目结构化
  validate_answers.py    答案数量/字母校验（含一次真实 3 门课答案样本）
  05_submit_batch.js     批量作答 + 提交 + 解析分数（断点续跑）
  06_finish_read_task.js 阅读任务点完成
  07_check_progress.js   打印各课 Tasks Completed + 提交统计
  08_fetch_dowork.js     doWork 路线：抓 work list / 整页 doWork → dowork/work.html 等
  09_parse_dowork.py     doWork 解析：题目/选项/空数/LaTeX → dowork_parsed.json、dump、答案模板
  10_fill_dowork_answers.js 填单选/多选/判断/UEditor 填空；默认 save+reload verify；CX_DOWORK_SUBMIT=1 才提交
  11_fetch_work_view.js  提交后从 prompt 调 viewWork()/打开详情，保存 view.html/view.txt
  12_parse_work_view.py  解析详情得分/我的答案/正确答案/解析 → dowork_view_parsed.json、dowork_wrong.md
references/
  details.md             URL 模板、接口字段、页面结构细节（章节测验/课后习题）
  dowork.md              doWork URL、DOM 字段、提交锁定证据、2026-12-22 案例与提交前核对清单
```