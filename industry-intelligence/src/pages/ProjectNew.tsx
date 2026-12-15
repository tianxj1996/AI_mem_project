import { App as AntApp, Button, Card, Col, Form, Input, InputNumber, Modal, Row, Steps, Upload } from 'antd'
import { CheckCircleFilled, ExperimentOutlined, InboxOutlined, LoadingOutlined, RobotOutlined } from '@ant-design/icons'
import { useEffect, useRef, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router'
import { api, SAMPLE_INPUT, type Project, type ProjectInput } from '../services/api'
import { COLORS } from '../theme'
import { PageHeader } from '../components/PageHeader'
import { hudTitle } from '../components/tech'

/** 模拟的 AI 生成阶段：每阶段约 1.5 秒，逐条出现分析文字 */
const stages = (v: ProjectInput) => [
  { title: '图纸解析', lines: [`读取 ${v.drawingFile?.name ?? '测绘资料'}`, v.scale ? `识别图纸比例 ${v.scale}，基准尺寸已对齐` : '未提供比例，按可用面积估算', '提取墙体、柱网、门洞与障碍'] },
  { title: '场地与物流识别', lines: [`可用区域 ${v.area.toLocaleString()} m²`, `来料：${v.infeedLocation}`, `出站：${v.outfeedLocation}`] },
  { title: '工艺模板选择', lines: [`箱件 ${v.caseSize}${v.caseWeightKg ? `、${v.caseWeightKg} kg` : ''}，托盘 ${v.palletSize}`, '匹配模板：整层抓取 + 缠膜出站（3 层 × 5 箱）'] },
  { title: '设备选型', lines: ['卸车柔性输送机、排箱辊道、成层链式移载机', '六轴码垛机器人 + 整层真空吸盘', '空托盘供给机、缠膜机、出站转台、AGV × 2'] },
  { title: '布局计算', lines: ['排布 15 台关键设备，生成设备 ID、安装位置与朝向', `对接标高 ${(v.dockHeightMm ?? 1000).toLocaleString()} mm，校核设备间距与通道宽度`] },
  { title: '约束校核', lines: ['安全围栏与光幕覆盖码垛单元 3 个入口', '未发现布局冲突；3 项待确认（对接标高、真实机型、节拍）'] },
]

const STAGE_MS = 1500

type FormValues = ProjectInput & { upload?: { name: string; size?: number }[] }

export function ProjectNew() {
  const nav = useNavigate()
  const [sp] = useSearchParams()
  const fromId = sp.get('from')
  const [form] = Form.useForm<FormValues>()
  const { message } = AntApp.useApp()
  const [source, setSource] = useState<Project | null>(null)
  const [existingFile, setExistingFile] = useState<ProjectInput['drawingFile']>()
  const [gen, setGen] = useState<{ input: ProjectInput; stage: number; line: number } | null>(null)
  const timer = useRef<ReturnType<typeof setInterval> | null>(null)
  const finishing = useRef(false)

  useEffect(() => {
    if (!fromId) return
    void api.getProject(fromId).then((p) => {
      if (!p) return
      setSource(p)
      const input = p.versions[p.versions.length - 1]!.input
      setExistingFile(input.drawingFile)
      form.setFieldsValue(input)
    })
  }, [fromId, form])

  useEffect(() => () => { if (timer.current) clearInterval(timer.current) }, [])

  const finish = async (input: ProjectInput) => {
    if (finishing.current) return
    finishing.current = true
    if (timer.current) clearInterval(timer.current)
    const p = source ? await api.regenerate(source.id, input) : await api.createProject(input)
    message.success(source ? `已生成方案 v${p.versions.length}，产出需重新计算` : '方案已生成')
    nav(`/projects/${p.id}?tab=design`)
  }

  const start = (input: ProjectInput) => {
    finishing.current = false
    const st = stages(input)
    setGen({ input, stage: 0, line: 0 })
    const linesPerTick = 1
    timer.current = setInterval(() => {
      setGen((g) => {
        if (!g) return g
        const cur = st[g.stage]!
        if (g.line + linesPerTick < cur.lines.length) return { ...g, line: g.line + linesPerTick }
        if (g.stage + 1 < st.length) return { ...g, stage: g.stage + 1, line: 0 }
        if (timer.current) clearInterval(timer.current)
        setTimeout(() => void finish(input), 600)
        return { ...g, stage: st.length, line: 0 }
      })
    }, STAGE_MS / 2)
  }

  const onSubmit = (v: FormValues) => {
    const file = v.upload?.[0]
    const { upload: _u, ...rest } = v
    const input: ProjectInput = { ...rest, drawingFile: file ? { name: file.name, size: file.size ?? 0 } : existingFile }
    start(input)
  }

  const fillSample = () => {
    const { drawingFile, ...fields } = SAMPLE_INPUT
    form.setFieldsValue(fields)
    setExistingFile(drawingFile)
    message.info('已填入示例资料')
  }

  const st = gen ? stages(gen.input) : []

  return (
    <>
    <PageHeader
      title={source ? `修改资料 · ${source.name}` : '创建方案'}
      subtitle={source ? `当前为方案 v${source.versions.length}，重新生成后将产生 v${source.versions.length + 1}，旧版本测算结果保留。` : '上传厂房图纸或测绘资料，填写可用面积与码垛需求，AI 生成码垛流水线设计。'}
    >
      <Steps current={0} style={{ maxWidth: 820 }} items={[{ title: '上传资料与需求' }, { title: 'AI 生成设计' }, { title: '2D/3D 预览与产出测算' }]} />
    </PageHeader>
    <div className="page" style={{ paddingTop: 20 }}>
      <Form form={form} layout="vertical" onFinish={onSubmit} requiredMark="optional" scrollToFirstError>
        <Row gutter={[24, 16]}>
          <Col xs={24} md={17}>
            <Card title={hudTitle('基本信息', 'BASICS')} style={{ marginBottom: 20 }}>
              <Form.Item name="name" label="方案名称" rules={[{ required: true, message: '请填写方案名称' }]}>
                <Input placeholder="如：华东物流中心 · 末端码垛线" />
              </Form.Item>
            </Card>

            <Card title={hudTitle('厂房空间', 'SITE')} style={{ marginBottom: 20 }}>
               <Form.Item name="upload" valuePropName="fileList" getValueFromEvent={(e: { fileList?: unknown[] }) => e?.fileList} label="厂房平面图或测绘资料" extra="支持有比例或已知尺寸的 DWG / PDF / 图片，以及结构化测绘表">
                <Upload.Dragger beforeUpload={() => false} maxCount={1} accept=".dwg,.pdf,.png,.jpg,.jpeg,.xlsx,.csv">
                  <p className="ant-upload-drag-icon"><InboxOutlined /></p>
                  <p className="ant-upload-text">点击或拖拽文件到此处上传</p>
                  <p className="ant-upload-hint">{existingFile ? `已有资料：${existingFile.name}（${(existingFile.size / 1024 / 1024).toFixed(1)} MB）` : 'DWG、PDF、图片或测绘表'}</p>
                </Upload.Dragger>
              </Form.Item>
              <Row gutter={16}>
                <Col xs={24} md={8}>
                  <Form.Item name="area" label="可用面积" rules={[{ required: true, message: '请填写可用面积' }]}>
                    <InputNumber min={1} style={{ width: '100%' }} suffix="m²" />
                  </Form.Item>
                </Col>
                <Col xs={24} md={16}>
                  <Form.Item name="scale" label="比例或已知基准尺寸" extra="缺少比例时只能生成概念方案">
                    <Input placeholder="如：1:100，或 A 轴至 D 轴 24 m" />
                  </Form.Item>
                </Col>
              </Row>
              <Form.Item name="obstacles" label="墙柱门、障碍与通道">
                <Input.TextArea rows={2} placeholder="如：柱网 8 m × 8 m；南侧保留 1.4 m 人行通道" />
              </Form.Item>
            </Card>

            <Card title={hudTitle('进出接口', 'INTERFACES')} style={{ marginBottom: 20 }}>
              <Row gutter={16}>
                <Col span={12}>
                  <Form.Item name="infeedLocation" label="来料位置与方向" rules={[{ required: true, message: '请填写来料位置' }]}>
                    <Input placeholder="如：西侧卸货月台，自西向东" />
                  </Form.Item>
                </Col>
                <Col span={12}>
                  <Form.Item name="outfeedLocation" label="出站点" rules={[{ required: true, message: '请填写出站点' }]}>
                    <Input placeholder="如：东侧货架区，AGV 入库" />
                  </Form.Item>
                </Col>
                <Col span={12}>
                  <Form.Item name="conveyorWidthMm" label="既有输送线带宽">
                    <InputNumber min={0} style={{ width: '100%' }} suffix="mm" />
                  </Form.Item>
                </Col>
                <Col span={12}>
                  <Form.Item name="dockHeightMm" label="对接标高">
                    <InputNumber min={0} style={{ width: '100%' }} suffix="mm" />
                  </Form.Item>
                </Col>
              </Row>
            </Card>

            <Card title={hudTitle('码垛需求', 'REQUIREMENTS')} style={{ marginBottom: 20 }}>
              <Row gutter={16}>
                <Col span={12}>
                  <Form.Item name="caseSize" label="包装尺寸" rules={[{ required: true, message: '请填写包装尺寸' }]}>
                    <Input placeholder="长 × 宽 × 高，如 600 × 400 × 400 mm" />
                  </Form.Item>
                </Col>
                <Col xs={12} md={6}>
                  <Form.Item name="caseWeightKg" label="单箱重量">
                    <InputNumber min={0} style={{ width: '100%' }} suffix="kg" />
                  </Form.Item>
                </Col>
                <Col xs={12} md={6}>
                  <Form.Item name="targetPerHour" label="目标产能">
                    <InputNumber min={0} style={{ width: '100%' }} suffix="箱/h" />
                  </Form.Item>
                </Col>
                <Col span={12}>
                  <Form.Item name="palletSize" label="托盘尺寸" rules={[{ required: true, message: '请填写托盘尺寸' }]}>
                    <Input placeholder="如：1200 × 1000 mm" />
                  </Form.Item>
                </Col>
                <Col span={12}>
                  <Form.Item name="pattern" label="垛型" rules={[{ required: true, message: '请填写垛型' }]}>
                    <Input placeholder="如：每层 5 箱，3 层" />
                  </Form.Item>
                </Col>
                <Col span={24}>
                  <Form.Item name="gripper" label="抓取方式" rules={[{ required: true, message: '请填写抓取方式' }]} style={{ marginBottom: 0 }}>
                    <Input placeholder="如：整层真空吸盘 / 单箱夹爪" />
                  </Form.Item>
                </Col>
              </Row>
            </Card>
          </Col>

          <Col xs={24} md={7}>
            <div style={{ position: 'sticky', top: 'calc(var(--nav-h) + 16px)' }}>
              <Card style={{ marginBottom: 16, background: '#f5f8ff', borderColor: '#e1eaff' }}>
                <RobotOutlined style={{ fontSize: 26, color: COLORS.primary }} />
                <div style={{ fontSize: 17, fontWeight: 600, margin: '10px 0 6px' }}>AI 将生成</div>
                <ul style={{ paddingLeft: 18, margin: 0, color: COLORS.sub, lineHeight: 1.9, fontSize: 14 }}>
                  <li>工艺步骤与物料流向</li>
                  <li>设备清单（含设备 ID、位置、朝向）</li>
                  <li>空间布局与布局依据</li>
                  <li>待确认项</li>
                </ul>
              </Card>
              <Card size="small" style={{ marginBottom: 16 }}>
                <div style={{ fontSize: 14, color: COLORS.sub, marginBottom: 10 }}>没有现成资料？可用示例资料快速体验。</div>
                <Button block icon={<ExperimentOutlined />} onClick={fillSample}>填入示例资料</Button>
              </Card>
              <Button type="primary" size="large" block htmlType="submit" icon={<RobotOutlined />}>
                {source ? `重新生成（v${source.versions.length + 1}）` : '生成方案'}
              </Button>
            </div>
          </Col>
        </Row>
      </Form>

      <Modal open={!!gen} closable={false} mask={{ closable: false }} footer={null} width={640} centered>
        {gen && (
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 4 }}>
              <RobotOutlined style={{ fontSize: 22, color: COLORS.primary }} />
              <span style={{ fontSize: 18, fontWeight: 600 }}>AI 正在生成码垛流水线设计</span>
            </div>
            <div style={{ color: COLORS.sub, fontSize: 13, marginBottom: 16 }}>{gen.input.name}</div>
            <Steps
              orientation="vertical"
              size="small"
              current={gen.stage}
              items={st.map((s, i) => ({
                title: s.title,
                icon: i < gen.stage ? <CheckCircleFilled style={{ color: '#16a34a' }} /> : i === gen.stage ? <LoadingOutlined /> : undefined,
                content:
                  i <= gen.stage ? (
                    <div style={{ fontSize: 13, color: COLORS.sub, lineHeight: 1.8, paddingBottom: 4 }}>
                      {s.lines.slice(0, i < gen.stage ? s.lines.length : gen.line + 1).map((l) => <div key={l}>› {l}</div>)}
                    </div>
                  ) : null,
              }))}
            />
            <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 8 }}>
              <Button onClick={() => void finish(gen.input)}>跳过</Button>
            </div>
          </div>
        )}
      </Modal>
    </div>
    </>
  )
}
