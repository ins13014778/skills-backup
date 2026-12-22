# 学习通（超星）自动化技术细节

## 1. 域名与页面

| 用途 | URL |
|---|---|
| 登录入口 | `https://i.chaoxing.com/`（登录框 `#phone` `#pwd`、自定义勾选框 `span.check-input`、按钮 `#loginBtn`（onclick=loginByPhoneAndPwd）） |
| 我的课程 | `https://mooc1.chaoxing.com/visit/interaction`（含 `a[href*="stucoursemiddle"]` 课程入口） |
| 课程中间页 | `https://mooc1.chaoxing.com/mooc-ans/visit/stucoursemiddle?courseid=...&clazzid=...&vc=1&cpi=...&ismooc2=1&v=2` |
| 章节清单（studentcourse） | `https://mooc2-ans.chaoxing.com/mooc2-ans/mycourse/studentcourse?courseid=&clazzid=&cpi=&ut=s&t=<ms>&userId=&enc2=&stuenc=` —— 从中间页或章节页的 `iframe[src*="studentcourse"]`（id 常为 `frame_content-zj`）拿到完整 URL |
| 章节学习页 | `https://mooc1.chaoxing.com/mycourse/studentstudy?chapterId=<id>&courseId=<courseid>&clazzid=<clazzid>&cpi=&enc=&mooc2=1&hidetype=0&fanyaVersion=0&openc=`（课程页点 `#cur<chapterId>` 即可跳转，避免拼 enc） |
| 章节卡片（cards） | `https://mooc1.chaoxing.com/mooc-ans/knowledge/cards?clazzid=&courseid=&knowledgeid=<章节id>&num=<0..5>&ut=s&cpi=&v=2025-0424-1038-3&mooc2=1&isMicroCourse=false&editorPreview=0` |
| 测验页（api/work） | `https://mooc1.chaoxing.com/mooc-ans/api/work?api=1&workId=<workid>&jobid=work-<workid>&originJobId=work-<workid>&needRedirect=true&skipHeader=true&knowledgeid=<chapterId>&ktoken=<ktoken>&cpi=<cpi>&ut=s&clazzId=<clazzid>&type=&enc=<enc>&utenc=undefined&mooc2=1&courseid=<courseid>` |
| 已批阅页 | `https://mooc1.chaoxing.com/mooc-ans/work/selectWorkQuestionYiPiYue?...`（提交后跳转） |
| 阅读任务接口（finishJob 内部） | `GET /mooc-ans/job/readv2?jobid=read-<id>&knowledgeid=<chapterId>&courseid=&clazzid=&jtoken=<jtoken>&checkMicroTopic=true&microTopicId=&courseEngineInfo=` |

## 2. studentcourse 页面 DOM（章节清单）

- 每章：`li .chapter_item`，`id="cur<chapterId>"`，`onclick="toOld(courseid, chapterId, clazzid, 0)"`，`title`=章节名。
- 小节号：`.catalog_sbar`（如 `1.2`）；小节名：`title`（如"音乐的艺术本质"）。
- 状态：`.bntHoverTips` 的 text，未完成含 `unfinished`（如 `1unfinished`），已完成 `Completed`。
- 任务点数量：`.knowledgeJobCount` 的 value。
- 进度：`document.body.innerText` 里 `/Tasks Completed[^\n]*/i` → `Tasks Completed: 54/106`。

## 3. cards 页面里的 work 元数据

`knowledge/cards` HTML 内有内联 JS：

```js
mArg = {"attachments":[{"property":{"module":"work","workid":"...","worktype":"workA","title":"..."},"enc":"...",...}], "defaults":{"ktoken":"...", "cpi":..., "courseid":..., "clazzid":..., "knowledgeid":...}}
```

- `attachments[].property.module === 'work'` → 取 `property.workid`、`attachments[0].enc`、`defaults.ktoken`。
- 同一章节可能有多段卡片（`num=0,1,2...`），逐 num 抓到出现 work 为止；配音/PPT 章节可能只有 `insertvideo` 等模块。
- module 为 `read` 的附件是"阅读"任务：`jobid: "read-219328426"`，`property.title` 是书名。
- 用正则 `/mArg\s*=\s*(\{[\s\S]*?\});/` 抠 JSON。

## 4. api/work 测验页 DOM

- 题目块：`.TiMu`；每题 `div.singleQuesId` 内 `id="question<qid>"`，`<div class="TiMu newTiMu" data="0|1|3">`（0 单选、1 多选、3 判断）。
- 题干：`.fontLabel` 之内的 HTML；选项：`li[onclick^="addChoice"]`（单选/判断）或 `li[onclick^="addMultipleChoice"]`（多选），`li[qid="<qid>"]`。
- 选项结构：`<span class="num_option ..." data="B">B</span>`（显示字母）+ `<a class="fl after">选项文本</a>`。
  - **多选**：显示字母与 data 顺序被打乱（例如显示 A 的 data 可能是 D）。
  - **判断**：data 为 `"true"` / `"false"`。
- 选择后页面自动把答案写入隐藏域 `#answer<qid>`（判断写入 true/false）。
- 提交：`a.btnSubmit` → 弹窗（`#popok` 提交 / `#popno` 取消）→ 成功后跳到 `selectWorkQuestionYiPiYue`。
- 结果页正文（被 app 翻译成英文样式）：`This time100score`、`My Answer： B 25.0score`。正则 `/This time\s*([\d.]+)\s*score/i`。
- 结果页不显示正确答案；同测验可重复提交（`limitWorkSubmitTimes=100`）。

## 5. font-cxsecret 解码原理

- 加密样式：`@font-face{font-family:font-cxsecret; src:url(data:font/ttf;base64,....)}` + 元素使用 `font-family:font-cxsecret`。
- 字体把常用汉字的 glyph 与码点做了随机映射（每个页面一个随机字体）。
- 解码（`parse_quizzes.py`）：
  1. `re.search(r'font-cxsecret[^}]*base64,([A-Za-z0-9+/=]+)', html)` 取 base64。
  2. `TTFont(...)` 取 `getBestCmap()`；`ImageFont.truetype(ttf, 96)` 逐码点渲染。
  3. 渲染出的字形裁剪 bbox → 居中到方形画布 → resize 64×64 → /255 归一化向量。
  4. 参考矩阵：GB2312 6763 个汉字用 `NotoSansCJK-Regular.ttc`（index=2 即 SC）同法渲染（`font_ref.py`）。
  5. MSE `||ref - v||^2 = REF_SQ - 2*REF·v + v·v` 取 argmin → 明文汉字。
- 解码后要套用到题干、选项文本（`'text'` 字段），并把原显示字母保留（`'letter'`）。

## 6. 阅读任务点（read）细节

- 章节 cards 页里的结构：卡片内嵌 `iframe src="/ananas/modules/read/indexV2.html?v=..."` → 再内嵌 `iframe src="/mooc-ans/readv2job/preview?jobid=read-...&..."`。
- 预览 iframe 的 JS 里绑定点击：`$(".readInfo").on('click', function(){ if (learnMode && data.jobid) { parent.finishJob(data.jobid); } top.window.open(lookUrl); })`。
- `finishJob(jobid)` 在 read/indexV2 的上下文里发 `Ext.Ajax.request` 到 `/mooc-ans/job/readv2?jobid=...&knowledgeid=<chapterId>&courseid=<courseid>&clazzid=<clazzid>&jtoken=<jtoken>&checkMicroTopic=true&microTopicId=&courseEngineInfo=false`。
- 所以只需：章节学习页 → cards iframe → read/indexV2 iframe → preview iframe → `previewDoc.querySelector('.readInfo').click()`（跨 iframe 需同源 `contentDocument` 逐层取；用 try/catch 包住）。
- 点击后 `top.window.open(lookUrl)` 会开新标签（可忽略），任务点随即变 Completed（刷新课程页 `Tasks Completed: 59/59`）。

## 7. 一次真实运行的数据（2026-12，3 门课）

- 音乐鉴赏（中央音乐学院 周海宏）courseid=268588758 clazzid=158341611 — 52 个章节测验，506→106 个任务点
- 新青年·习党史——南京大学青年纽扣课堂 courseid=268588760 clazzid=158341614 — 29 个课后习题 + 30.1 阅读任务点
- 走近中华优秀传统文化 courseid=268588747 clazzid=158344299 — 33 个章节测验
- 总计 114 个 work 测验 / 504 题（单选 269、多选 89、判断 146），全部提交成功；三次提交过程共约 10 分钟。
- 答案与提交结果样本：`scripts/validate_answers.py`（答案字典）、真实 `submit_state.json` 中平均分 music 86.8 / party 89.0 / culture 91.3。