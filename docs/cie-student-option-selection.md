# CIE 学生选 Option 逻辑

状态：设计文档。尚未改学生报名界面、代码或数据库。

适用系列：学校当前系列名是 **CX374 Cambridge Exam May 2027**。官方目录来源是 **China Guide to Making Entries – June 2027 v2**，China administrative zone 5。

November 2026 的 option / 试卷号不能当作这个系列的官方目录。例如 9618 在 November 2026 是 `AY / BR / CY / GR / SY` 和试卷 `12 / 22 / 32 / 42`；June 2027 是 `AZ / BZ / CU / FU / SZ` 和试卷 `13 / 23 / 33 / 43`。

## 1. 要解决的问题

Cambridge 规定考生必须报完整 **entry option**（syllabus code + option code），不能只报其中一部分 component。

当前学生界面在选完 syllabus 后，先给出 `AZ`、`BZ`、`FU` 这类 option code。学生看不懂代码，也不知道自己该走哪条路。Option guide 要等选中之后才出现，而且使用 Linear、Staged、Best of Both 这些内部标签。

目标界面改为：

1. 先问学生能回答的处境。
2. 系统根据答案选出唯一匹配的官方 option。
3. 确认页只核对 component，学生不能勾选或取消试卷。
4. Option code 放在确认页底部，方便和学校通知对照。

## 2. 官方规则

以下用语来自 June 2027 指南。系统内部标签不是指南原文。

| 官方概念 | 含义 |
|---|---|
| Entry option | 必须整组报名。Component 是 option 自带的组合。 |
| Carry forward | 标题含 `Carried Forward` 的 component。IGCSE 科目成绩 13 个月内可结转 1 次；AS Level 可结转 2 次。 |
| Staged Assessment | 带 `*` 的 AS & A Level 科目，可用 13 个月内的 AS 成绩完成 A Level。语言科目除外。 |
| AS Level only | option 标明 `(AS Level)`。 |
| 本系列考完整 A Level | 同时报 AS 和 A2 components，没有 Carried Forward。 |
| 用旧 AS 完成 A Level | 本系列只考 A2，并结转 June 或 November 的 AS Mark。 |
| 重考 AS 同时完成 A Level | 本系列再考 AS + A2，并结转以前的 AS；取较高的 AS 成绩。 |
| Double carry forward | 靠结转 component 拿到的 AS，不能再结转到 A Level。 |

系统内部把上述路径标成：

| 内部 route | 学生应看到的说法 |
|---|---|
| AS_ONLY | 只考 AS Level |
| LINEAR | 这学期考完整资格，不用以前成绩 |
| STAGED | 使用以前的 AS 成绩，这学期只考 A2 |
| BEST_OF_BOTH | 重考 AS，并保留以前 AS，取较高成绩 |
| OTHER / UNKNOWN | 不给学生猜；由 Exams Office 确认 |

June 2027 指南正文没有使用 Linear、Best of Both。学生第一层选择也不使用这些词。

Edexcel 科目名里的 `Biology (Linear)` 是官方 Subject 名称，和 CIE Entry Route 分开处理。

CIE Carry forward 只记录 previous centre number 和 previous candidate number。它和 Edexcel Cash-In 不是同一件事。学生报名页不再提供 “Register with Cash-In”。

## 3. 界面原则

1. 学生选路径，系统选出 option，再展示 component。
2. 同一时间只显示当前问题，答完再进入下一问。
3. 已选答案可以返回修改；修改后重新计算 option。
4. 对不上任何官方 option 时，不允许 Register，并提示联系 Exams Office。
5. 未导入官方标题、或 EO 未确认的 option，不给学生选。
6. 学生不能勾选 component。
7. 结转 component 显示在「结转以前成绩，不用再考」，不显示成缺考试。
8. 这学期要考的 component 显示考试日和开始时间（已知时）。
9. 官方标题按指南原文显示。例如 9618 的 `98 November AS Mark (12, 22) Carried Forward` 保持 `(12, 22)`，不改成 `13, 23`。

## 4. 共同流程

```text
打开 My Exam Registrations
  → 选择 Cambridge 报名窗口
  → 搜索 syllabus
  → 按科目类型回答问题
  → 系统选出唯一 option
  → 确认页核对 component
  → 如需结转：确认 previous results，再选 This school / Another centre
  → Register
```

问答结束后，所有科目进入同一张确认页。示例：

```text
9618 Computer Science
A Level · 使用 June AS 成绩

这学期要考
33  Advanced Theory 33          日期 · 时间
43  Practical 43                日期 · 时间

结转以前成绩，不用再考
89  June AS Mark (13, 23) Carried Forward

Option BZ
[ Register ]
```

确认页把 component 分成三组：

- 这学期要考
- 结转以前成绩，不用再考
- 其他评估，例如 coursework / project

Sitting component 只包括 Examination 和 Other。Carry forward 不要求本系列考试场次。

## 5. 问题类型

按科目结构提问，不按 option code 提问。

| 科目结构 | 要问的问题 |
|---|---|
| IGCSE 理科，如 0610 / 0620 / 0625 | Core 或 Extended → Practical Test 或 Alternative to Practical |
| IGCSE 数学，如 0580 | Core 或 Extended |
| IGCSE 单一 option，如 0452 | 无需再选路径；直接进入确认页 |
| AS & A Level，无实验变体，如 9618 | AS 或 A Level → 是否使用旧 AS → 旧成绩系列 |
| AS & A Level 理科，如 9700 / 9701 / 9702 | 同上，并在这学期还要考实验时选择 37 或 38 |
| 有 coursework 结转的 IGCSE | 在 Core / Extended 之后，再问这学期提交还是结转以前分数；这类 option 导入后须 EO 确认 |

只有一种官方组合的科目，按官方唯一组合处理，不编造 option code。指南中 `Leave Blank` 的科目同样按唯一组合处理。

## 6. 样例科目对照

下列对照来自 June 2027 指南原表。

### 6.1 9618 Computer Science

官方 component：

| Code | 官方标题 | 时长 |
|---|---|---|
| 13 | Theory Fundamentals 13 | 1h30m |
| 23 | Fundamental Problem Solving & Programming Skills 23 | 2h |
| 33 | Advanced Theory 33 | 1h30m |
| 43 | Practical 43 | 2h30m |
| 89 | June AS Mark (13, 23) Carried Forward | — |
| 98 | November AS Mark (12, 22) Carried Forward | — |

43 是 Practical examination。89 / 98 才是 carry forward。

问题顺序：

1. 你这次要拿什么？只考 AS Level / 考完整 A Level
2. 如果考 A Level：有没有过去 13 个月的 AS 成绩要用？没有，这学期全部重考 / 有，这次只考 A2 / 有，但这学期还想重考 AS，取较高成绩
3. 如果只用以前的 AS：成绩是哪个系列？June / November

| 学生选择 | Option | 这学期要考 | 结转 |
|---|---|---|---|
| 只考 AS | SZ | 13, 23 | 无 |
| A Level，全部重考 | AZ | 13, 23, 33, 43 | 无 |
| 只用 June AS，只考 A2 | BZ | 33, 43 | 89 |
| 只用 November AS，只考 A2 | CU | 33, 43 | 98 |
| 重考 AS 并保留旧成绩 | FU | 13, 23, 33, 43 | 89, 98 |

FU 的 Best of Both 至少需要一份有效的以前 AS 成绩。第一阶段仍只保存一条 previous centre + candidate 记录。

9699 Sociology 在 June 2027 也是 `AZ / BZ / CU / FU / SZ` 和试卷 `13 / 23 / 33 / 43`，可复用 9618 的问法。9609、9706、9489 导入前仍须再对原表。

9990 Psychology 在 June 2027 仍是 `AY / BY / CY / DY / SY` 和试卷 `12 / 22 / 32 / 42`。问法与 9618 相同，option code 和试卷号按该科官方表映射。

### 6.2 0610 Biology / 0620 Chemistry / 0625 Physics

这三科没有 AS 结转，也不问 Linear / Staged。

问题顺序：

1. 你考 Core 还是 Extended？
2. 实验怎么考？Practical Test / Alternative to Practical

| 学生选择 | Option | 这学期要考 |
|---|---|---|
| Core + Practical Test | FY | 12, 32, 52 |
| Core + Alternative to Practical | GY | 12, 32, 62 |
| Extended + Practical Test | BY | 22, 42, 52 |
| Extended + Alternative to Practical | CY | 22, 42, 62 |

Component 含义：

| Code | 含义 |
|---|---|
| 12 | Multiple Choice (Core) |
| 22 | Multiple Choice (Extended) |
| 32 | Theory (Core) |
| 42 | Theory (Extended) |
| 52 | Practical Test |
| 62 | Alternative to Practical |

November 2026 目录里 0610 / 0620 仍是 `BZ / CZ / FZ / GZ` 和 13 号卷，不能用于 May / June 2027。

### 6.3 0580 Mathematics

没有实验，也没有结转。每个 option 必须同时报两张卷：一张不用计算器，一张用计算器。学生不能只选其中一张。

问题：你考 Core 还是 Extended？

| 学生选择 | Option | 这学期要考 |
|---|---|---|
| Core | AZ | 13 Paper 13 Non-calculator (Core)；33 Paper 33 Calculator (Core) |
| Extended | BZ | 23 Paper 23 Non-calculator (Extended)；43 Paper 43 Calculator (Extended) |

November 2026 目录里 0580 是 `AY`（12+32）和 `BY`（22+42），不能用于 May / June 2027。

### 6.4 9700 Biology / 9701 Chemistry

A Level option 为 `AC / BC / CC / DC / HC / IC`。June 2027 另有 AS only：`S7`（14, 24, 37）、`S8`（14, 24, 38）。November 2026 JSON 目前没有 `S7`、`S8`。

官方 component：

| Code | 官方标题 |
|---|---|
| 14 | Multiple Choice 14 |
| 24 | AS Level Structured Questions 24 |
| 37 | Advanced Practical Skills 37 |
| 38 | Advanced Practical Skills 38 |
| 44 | A Level Structured Questions 44 |
| 54 | Planning, Analysis & Evaluation 54 |
| 62 | June AS Mark (14, 24, 37) Carried Forward |
| 63 | June AS Mark (14, 24, 38) Carried Forward |
| 72 | November AS Mark (14, 24, 37) Carried Forward |
| 73 | November AS Mark (14, 24, 38) Carried Forward |

问题顺序：

1. 你这次要拿什么？只考 AS Level / 考完整 A Level
2. 如果考 A Level：有没有过去 13 个月的 AS 成绩要用？
3. 如果只用以前的 AS：成绩是 June 还是 November？
4. 实验是哪一套？只在这学期还要考实验时询问：Advanced Practical Skills 37 / 38

| 学生选择 | Option | 这学期要考 | 结转 |
|---|---|---|---|
| 只考 AS + 37 | S7 | 14, 24, 37 | 无 |
| 只考 AS + 38 | S8 | 14, 24, 38 | 无 |
| A Level 全部重考 + 37 | AC | 14, 24, 37, 44, 54 | 无 |
| A Level 全部重考 + 38 | HC | 14, 24, 38, 44, 54 | 无 |
| 只用 June AS，只考 A2 | BC | 44, 54 | 62 和 63 |
| 只用 November AS，只考 A2 | CC | 44, 54 | 72 和 73 |
| 重考 AS + 取较高，实验 37 | DC | 14, 24, 37, 44, 54 | 62, 63, 72, 73 |
| 重考 AS + 取较高，实验 38 | IC | 14, 24, 38, 44, 54 | 62, 63, 72, 73 |

`BC` / `CC` 的官方 option 同时包含同一系列的两套 AS 结转 component。学生这次不考实验，因此不再选择 37 或 38。确认页把两套结转标题都列在「结转以前成绩，不用再考」。

9702 Physics 的 A Level 结构与 9700 相同。AS only 是 `SA`（14, 24, 37）和 `SB`（14, 24, 38），不是 `S7` / `S8`。

## 7. Carry forward

结转路径在确认页之后继续询问：

```text
Do you have previous results?
○ Yes
○ No
```

- 选 No：提示改选不用结转的路径，例如回到「这学期全部重考」。
- 选 Yes：再选 This school 或 Another centre。

This school：

- 使用 CIE board centre number 和该生 CIE candidate number。
- 学生不用填写这两项。
- 缺 CIE centre number 或该生 CIE candidate number 时，提示由 Exams Office 补全。

Another centre：

- 学生填写 previous centre number 和 previous candidate number。

其他已确认规则：

- 只有 ADMIN / EXAM_OFFICER 审核结转记录。
- 结转未审核完成前，不 lock、不出 fee statement。
- 报名窗口关闭后，学生不能再改结转信息。
- 报名当时不向学生收取 CIE 费用。
- 生产环境从未实际收取 CIE 费用。
- 学科老师确认是可选步骤。需要确认时，Register 后进入 awaiting subject-teacher confirmation。

## 8. 报名、场次和费用

Register 提交的是 `syllabusCode + optionCode`，以及需要时的 carry-forward 记录。

系统只为 sitting component 查找本窗口考试场次。缺场次时拒绝报名，并列出缺少的 examination component。结转项不要求场次。

CIE 费用按已注册的 syllabus option 收取一次，option 上分别设置 Normal / Late / High Late。Carry forward 和其他评估计入该 option 价格。Fee statement 上 CIE 一行对应一个 option，并列出 option code 和 component。

同一考生同一窗口同一 syllabus 只能保留一条有效 option 报名。官方注明不可同系列报考的科目，按 option 上的 disallowed syllabus 拦截。

## 9. 学生页不展示的内容

- 可勾选的 component 列表
- 把 Linear / Staged / Best of Both 当作第一层选择
- 把 Edexcel Linear / Modular 和 CIE 路径放在一起
- 未导入官方标题、或 EO 未确认的 option
- 让学生先理解 `BC`、`GY`、`BZ` 才能报名

Option code 只出现在确认页底部，以及报名成功后的记录中。

## 10. 当前实现与本文档的差别

当前学生表单 `CieOptionRegistrationForm` 仍是：

1. 搜索 syllabus
2. 用 option code 做 tab
3. 显示 Option guide 和 component 列表
4. 结转 option 再问 previous results 和 This school / Another centre

本文档描述的是下一步学生选 option 的目标逻辑。落地前还需要：

1. 按 June 2027 指南做成经逐科核对的官方目录。
2. 导入时停用该系列的旧 option，避免新旧代码同时出现。
3. 核对本系列考试场次是否已改到新试卷号。
4. Coursework / Project 结转、缺标题、非本系列来源的 option 保持 EO 审核。

学校已开出的 CIE 科目都要进入 June 2027 目录。本文档目前完整写出 9618、0610、0620、0625、0580、9700、9701、9702 的问法；其余科目按第 5 节的问题类型归类后，再补「问题 → option」对照。

## 11. 不在本文档范围内

- 改 Edexcel / AQA 报名流程
- 把 CIE Carry forward 做成 Cash-In
- 在本机对生产库执行 `--apply`
- 编造 May 2027 Component Title；官方目录以 June 2027 China Guide 为准
