# 本地确定性经营工具：domain-v1.0.0

本说明对应 `engineering_harness.tools.domain.HANDLERS` 的九个工具。工具接收核心构造的 `ToolContext`，通过注册表规定的角色读取不可变输入资产，返回 `ProducedArtifact`。不读任意文件路径，不执行输入中的代码，不联网、不调用模型、不提交银行申请。

完整、可调用的合成用例见 `fixtures/domain-demo.json`：每步包含 `tool / params / inputs / expected_output_roles`；检索步骤另含 `knowledge_records`。其中金额、身份、审批、授权、银行产品均为**合成测试数据**；零哈希是未核验占位符。实际编排应使用本次运行产出的资产替代用例中展开的中间输入，并由资产服务绑定真实 ID、哈希和权限，不能把这些占位引用当成工程或银行证据。

## 共同约束

- 金额和比率输入使用十进制字符串或整数；不接受 `float / bool / null / NaN / Infinity`。`null` 触发 `INPUT_INCOMPLETE`；金额按两位小数校验，单价、比率、数量可有更多位。计算使用 Decimal，货币输出为两位字符串、`ROUND_HALF_UP`，负零归一为 `0.00`。
- 输入和计算金额绝对值上限为 `1e24`。月数上限 1200；超限、未知单位、未知算法与不支持的金融条款明确报错。
- `calculation_policy / parser_profile / validation_profile / template_version` 是请求引用，输出同时记录 `requested_policy` 与固定的 `engine_version`。它们不装载代码或自定义公式；实际能力由本文规定。若需新的税务或银行算法，必须新增经过测试的工具版本，不能仅更换引用字符串。
- JSON 输出都有 `input_sources`，包含实际输入资产 ID、SHA256 和 JSON 根定位；有缺项的可继续草案会返回 `missing_fields`。成功执行不表示通过人工审批。成本不完整时 `total_investment=null`，已知小计单列。
- `checks` 是限定范围的计算/结构检查。测绘结构通过不证明现场安全，规则筛选通过不代表贷款批准。文档中包含的审批/授权引用由核心与业务审批流程独立核验。

## documents.parse

输入角色 `source` 使用资产本身的 MIME type 和字节内容：

| MIME | 实际处理 | 定位格式 |
|---|---|---|
| `application/json` | JSON 标量叶节点提取；最大嵌套 64 层 | RFC 6901 JSON Pointer，如 `/items/0/amount` |
| `text/csv`、`application/csv` | 标准库 CSV 严格解析，保留单元格内容 | `row:2;column:3`，逻辑 CSV 行和列均从 1 起 |
| `text/plain`、`text/markdown` | UTF-8/BOM 文本分行 | `line:1` |

输出 `extracted_document`，含 `segments:[{text,value?,citation}]`。原文只作为 `UNTRUSTED_SOURCE_DATA`；不执行宏、链接或指令。没有安装 PDF/Office/OCR 适配器，传入这些格式返回 `CAPABILITY_UNAVAILABLE`，不把文件字节伪装成解析结果。

## knowledge.retrieve

参数 `{query,as_of,max_items}`；`as_of` 使用 ISO datetime，最多返回 30 项。可选角色 `knowledge_scope` 的形状是 `{"source_ids":["artifact-id"]}`，只能进一步缩小范围。

核心先按租户、项目、当前用户 ACL 过滤 `ctx.knowledge`，工具再次检查显式租户与项目。每条候选格式：

```json
{
  "id":"chunk-1", "source_artifact_id":"artifact-1", "source_version":"v3",
  "sha256":"实际源文件SHA256", "locator":"page:3;paragraph:2",
  "text":"证据片段原文", "classification":"RESTRICTED",
  "tenant_id":"tenant-1", "project_id":"project-1",
  "verification_status":"VERIFIED",
  "effective_from":"2026-01-01", "effective_to":"2026-12-31",
  "claims":[]
}
```

`source_artifact_id` 也兼容 `source_id / artifact_id / id`；哈希兼容 `source_sha256`，定位兼容 `source_locator`。有效期、来源、定位或核验状态不明时排除；只接受 `VERIFIED / APPROVED`；`ARCHIVED / WITHDRAWN` 排除。排序是英语词项与中文单字/双字词项的交集计数，再按来源 ID、定位稳定排序，不宣称向量语义检索或答案正确率。返回 `evidence_bundle`，无结果为 `INSUFFICIENT` 和缺证项。原有 claims 仅原样携带，不由检索器生成结论。任一片段为受限或未知分类，输出按 `RESTRICTED` 保存，避免降密。

## survey.validate

必需顶层字段：`site_id,collected_at,collected_by,method,precision_note,frame,workspace,materials,pallet,arrival,operating_baseline,utilities,attachments`。

`frame` 必需 `id,origin,axes,length_unit,reference_points`；长度单位仅 `m / mm`。可选 `equipment` 为 `[{id,frame_id,...}]`，设备 ID 必须唯一，frame_id 必须指向所声明 frame。

`materials` 至少一项，每项含 `length,width,height,mass` 测量记录：

```json
{"value":"400","unit":"mm","source_artifact_id":"survey-file","source_locator":"row:4","measured_at":"2026-10-24T00:00:00Z","uncertainty":null,"confirmed_by":"site-engineer-id"}
```

尺寸须正数、单位 `m/mm`；质量须正数、单位 `kg/g`。精度不明使用显式 `uncertainty:null`。结果 `survey_report.validation_status` 是 `PASS/FAIL/UNKNOWN`，含缺项与来源检查。当前覆盖结构、材料数值/单位、重复设备、frame 引用与测量来源字段；**未验证所有空间拓扑、测量真伪、附件存在/哈希、设备安全距离、地面承载和完整接入条件**。结果显式带 `physical_safety_validated:false`、`attachment_hashes_verified:false`，完整现场验收须另接工程评审。

## cost.calculate

参数 `{scenario_id,calculation_policy}`。必需角色如下：

```json
{
  "bom":{"items":[{"id":"robot","quantity":"2","unit":"ea"}]},
  "quotes":{"items":[{"id":"quote-1","bom_item_id":"robot","unit":"ea","unit_price":"60000","tax_rate":"0","price_basis":"NET","currency":"CNY","valid_from":"2026-01-01","valid_to":"2026-12-31","scope_codes":["hardware"]}]},
  "cost_parameters":{
    "currency":"CNY","as_of":"2026-10-24","tax_policy":{"recoverable":false},
    "items":[{"id":"equipment","pricing_method":"QUANTITY_UNIT_PRICE","bom_item_id":"robot","quote_id":"quote-1"}]
  }
}
```

成本树以 `id,parent_id` 表达；有子节点的节点只能 `SUMMARY`，没有自有金额。叶节点方式如下：

| pricing_method | 必填数据 | 计算 |
|---|---|---|
| `QUANTITY_UNIT_PRICE` | `bom_item_id,quote_id`；报价含单位/有效期/税/范围 | BOM 数量 × 报价单价 |
| `LUMP_SUM` | `amount,tax_rate,price_basis,entity_id,scope_codes` | 非负固定金额 |
| `MANUAL_ADJUSTMENT` | 同上，另需 `reason` | 可正可负的显式调整 |
| `RATE_ON_BASE` | `base_item_ids,rate,tax_rate,entity_id,scope_codes` | 明确的唯一叶节点净额之和 × rate；本项按 NET |
| `SUMMARY` | 子节点，不允许另计自身成本 | 汇总子节点 |

只有根节点汇入总计，因此不会把子项和汇总再次相加。依赖有环返回 `COST_DEPENDENCY_CYCLE`，父节点未知、重复 ID、基数重复或指向汇总节点报错。税率必须显式给出且 0≤rate≤1；`NET` 为净额加税，`GROSS` 为含税额除 `(1+rate)` 后差额为税。每个叶节点先分币舍入后再汇总。

`entity_id` 默认使用 `bom_item_id`，`scope_codes` 可从报价继承。相同 `(entity_id,scope_code)` 出现在两项中返回 `COST_SCOPE_DUPLICATED`；缺范围生成缺项。要识别“打包控制柜＋独立控制柜”，需把两项映射到同一稳定实体和范围代码，工具不会从商品名称猜测范围。

输出 `cost_result` 包含 `known_subtotal:{net,tax,gross,investment},total_investment,complete,items`。缺报价或报价失效会保留已知小计，完整总投资置 null。货币必须一致，不自动查汇率；可选 `debt_schedule` 只留输入引用，融资费用不混入工程 CAPEX，交由现金流单独处理。当前 `recoverable` 是全局显式税口径；实际税可抵扣性、抵扣时点及不同税类须外部财务复核。

## loan.schedule

必需角色：

```json
{
  "loan_terms":{"principal":"120000","annual_rate":"0.12","term_months":12,"principal_grace_months":2,"repayment_method":"EQUAL_PRINCIPAL","interest_convention":"NOMINAL_MONTHLY","currency":"CNY"},
  "drawdown_plan":{"drawdowns":[{"month":0,"amount":"120000"}]}
}
```

支持 `EQUAL_PRINCIPAL / ANNUITY`、固定名义年利率÷12、一次性月 0 全额提款、宽限期内仍支付利息。`principal_grace_months` 包含在总期限内，且小于总期限。若提供 `rate_type`，必须 `FIXED`；禁止资本化利息。零利率单独分支；最后一期吸收分币差，检查本金归还总额等于提款额且余额归零。

可选 `fee_schedule={currency,fees:[{month,amount}]}`，费用单列，可在月 0 支付。自定义 `repayment_plan`、实际日计息、跨闰年日数、多个提款、浮动利率、资本化、提前偿还、负利率暂不支持，返回 `UNSUPPORTED_CALCULATION`，不会退化为近似结果。

输出 `debt_schedule.monthly` 包含从 0 到期限的 `opening_balance,drawdown,principal,interest,fees,debt_service,closing_balance`。`debt_service` 仅本金＋利息；`total_cash_paid` 包含费用。上述例子的总本金为 `120000.00`、利息 `9000.00`，第 3 月开始还本，每月本金 `12000.00`。这些是合成算术样例，不是真实贷款报价。

## cashflow.calculate

必需 `cost_result` 为完整输出、`operating_baseline` 与 `business_assumptions`：

```json
{
  "operating_baseline":{"currency":"CNY","monthly":[
    {"month":0,"baseline_operating_cash":"0","proposed_operating_cash":"0"},
    {"month":1,"baseline_operating_cash":"0","proposed_operating_cash":"12000"}
  ]},
  "business_assumptions":{"annual_discount_rate":"0.10","benefit_scopes":[],"monthly":[
    {"month":0,"capex":"120000","delta_nwc":"0","tax":"0","other_cash":"0","residual":"0"},
    {"month":1,"capex":"0","delta_nwc":"0","tax":"0","other_cash":"0","residual":"0"}
  ]}
}
```

两组月份必须一致且从 0 连续，不能让缺月份自动变零。经营输入是已形成明确口径的净经营现金额（税前，不含 CAPEX、营运资金、融资），`proposed - baseline` 为增量。人工实际现金节省、需求限制、产能爬坡和停机已经在月度输入反映；工具不会从仿真视频推断销售或雇员成本。`benefit_scopes` 明示计入收益的 `{entity_id,cost_code}`，重复报错；空列表表示调用方未声明明细范围，不等于完成业务收益范围审核。

公式：

```
project_fcf = proposed_operating_cash - baseline_operating_cash
              - tax - capex - delta_nwc + other_cash + residual
equity_fcf = project_fcf + drawdown - principal - interest - fees
monthly_discount = (1 + annual_effective_discount_rate)^(1/12) - 1
NPV = Σ FCF[month] / (1 + monthly_discount)^month
```

`tax` 是未加杠杆的显式现金税，非负；不推断利息税盾。`other_cash/residual` 非零需 `other_cash_source_id/residual_source_id`，同一 source_id 不可重复。CAPEX 月度之和必须与 `cost_result.total_investment` 一致。分期增值税支付/抵扣、补贴到账、残值需要在独立来源的现金流项中明确提供，本版本不建立税务子模型。

可选 `debt_schedule` 将提款、还本、利息、费用逐月接入，现金流期限必须覆盖所有债务月份。可选 `cfads_policy={id,scope:"PROJECT_INCREMENTAL"}` 时，每个事件必须额外提供 `cfads`；DSCR 为显式 CFADS÷当月本金利息，无债务月份 null/`NO_DEBT_SERVICE`，缺政策时 null/`POLICY_NOT_PROVIDED`。企业原债务和企业全口径 DSCR 未实现，`borrower_profile` 只作为输入引用保存；不把项目 DSCR 当企业 DSCR。

输出包括月度现金流、NPV、回收期、首次回正后再次转负标记、累计最低值对应资金缺口和最低 DSCR。回收期按首次负累计转非负的当月线性插值；未回收返回 null；从未出现初始投入为 `NO_INITIAL_OUTLAY`。IRR 当前明确 `NOT_IMPLEMENTED`。每次调用处理一个明确 scenario_id；悲观/基准/乐观情景分别调用，不能由模型自动编出缺失假设。

## loan.match

输入 `borrower_profile`、`funding_need`、`product_snapshot={products:[...]}`，可选 `cashflow_result`。匹配参数 `as_of,match_policy`。每个产品必需 `id,bank_ref,status:"ACTIVE",verification_status:"VERIFIED",effective_from,effective_to,eligibility_rule`。`demo_only:true` 的产品只能在 `ctx.environment=="demo"` 下参与。过期/撤回/非 demo 环境使用 demo 产品为 FAIL，缺有效性或条件数据为 UNKNOWN。

规则仅允许 `EQ,IN,GE,LE,BETWEEN,EXISTS,AND,OR`；最大深度 32，每个 AND/OR 最多 100 个子规则。例子：

```json
{"op":"AND","args":[
  {"op":"IN","field":"borrower.region","value":["DEMO"],"source_ref":"product-policy#section-1"},
  {"op":"LE","field":"funding.requested_amount","value":"200000","source_ref":"product-policy#section-2"}
]}
```

数值比较使用 Decimal；EQ/IN 进行严格类型比较。字段路径只允许点分隔字母/数字/下划线。缺借款人字段或规则来源为 UNKNOWN，`EXISTS` 对未提供字段也为 UNKNOWN，避免把未填当作不存在。AND 遇 FAIL 为 FAIL，否则有 UNKNOWN 为 UNKNOWN；OR 遇 PASS 为 PASS，否则有 UNKNOWN 为 UNKNOWN。

输出候选及逐条原因、资料清单、证据引用，`decision_type=RULE_SCREENING_ONLY,bank_approval=false`。仅按 PASS/UNKNOWN/FAIL 和稳定 ID 分组，不生成审批概率，不用未统一期限/金额/费用的名义利率排名。可附显式 `total_financing_cost`，只展示，不自动跨产品比较。

## application.prepare

参数 `recipient_bank_ref,package_profile`。必需：

- `borrower_profile={borrower_id,documents:[{document_type,artifact_id,sha256}],...}`；
- `loan_match_result` 为筛选结果；选出目标银行且 PASS 的候选；
- `approved_plan={borrower_id,status:"APPROVED",approval_ref,...}`；缺审批证据记缺项，借款人不一致直接报错；
- 可选 `customer_authorization={borrower_id,recipient_bank_ref,...}`，缺授权记缺项；主体/银行不一致报错。

候选产品的 `required_documents` 决定清单，缺清单不猜测。仅有材料 ID/hash 时标 `PRESENT_UNVERIFIED`；不宣称真实性已核验。输出 `application_package.status=DRAFT,submitted=false,authorization_verified=false`，分类 `RESTRICTED`。本工具不调用银行接口，不代签、不提交，不把字符串 `approval_ref` 或上传的授权文件当成核心审批记录。

## report.build

必需 `publication_manifest={title,sections:[{title,content,source_refs:[{artifact_id,sha256,locator}]}]}`；`content` 可为文本或 JSON 数据。输出确定性 `text/markdown` 的 `report` 与 JSON `report_manifest`，包含报告 SHA256、输入引用、章节来源、缺项和 `status=DRAFT,published=false`。

原始 Markdown、远端图片和 HTML 会转义，不执行内嵌脚本或访问 URL。不把输入中的引用当成已核验资产：`reference_hashes_verified=false`。银行受众输出 `RESTRICTED`。正式发布前核心须核对引用可达性、版本、ACL、审批和证据范围；本工具不将自行声明的发布状态带入报告。

## 验证

执行：`platform/.venv/bin/python -m pytest platform/tests/test_domain_tools.py -q`。

测试覆盖已知本金利息答案、零利率和尾差、宽限包含在期限内、费用单列、实际日计息能力拒绝、净/含税换算、树汇总不重复、缺报价/过期报价、重复范围/依赖环、有效年折现、月度现金流与债务整合、DSCR 零分母、CAPEX 对账、收益范围冲突、DSL 三值逻辑及代码拒绝、检索跨租户/过期/未核验过滤、结构化引用、未实现 PDF、报告注入转义和输出哈希。
