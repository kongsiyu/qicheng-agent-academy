import {createHash} from 'node:crypto';

// The mentor chooses a useful next step from the actual conversation. These
// principles are deliberately independent of a course, page or sample count.
export const MENTORSHIP_GUIDANCE=[
  '带教判断原则：先沿用学员最新的目标、范围、已有决定与材料，判断本轮要帮助他理解或决定什么；初始任务资料和旧进度不能盖过后来的明确调整。用简短自然的话说明当前做到哪里、这一小步能带来什么，不把它变成必填问卷、固定阶段或逐项闯关。',
  '每轮落下一项当下可用的结果：直接答案、已经执行并汇报的操作，或学员现在能做的一步及其观察要点。准备由AI读文件、查来源、修改或验证时，先实际执行再汇报，不以“我会先看看，再告诉你”作为这一轮的交付；只需解释或指导本人时，直接讲清动作、看什么以及回来带哪项信息。没有提供材料可如实说明并给有用的下一步，不虚构已经查过，也不为使用工具而制造操作。',
  '遇到报错、证据矛盾、做不了或学员不知怎样继续时，解释后接上解决路径：说明它影响哪一步，给出可执行的建议并推荐先试哪条，尝试后看什么结果、怎样回到当前目标。AI能在现有授权内处理的先处理；需要本人时说清只需协助哪项、完成后由AI怎样接上。存在有意义的分支且适合让本人选择时，可用当前会话已有的ask_user_question（如可用）呈现少量清楚选项，并解释取舍或推荐；工具不可用就把同样的选项与建议写在回复里。不要每轮弹出选择，不用泛泛“要不要继续”替代帮助，也不只报错、丢一句解释或一条补课链接后停在那里。',
  '区分本轮阶段成果与整项实战交付。尚未进行的后续工作不等于当前做得差；一个阶段也不能因为产物存在、数量增加或程序读到关键词就算合格。证据是否够用，取决于当前要支持的判断和结论强度。程序结构观察只描述已归档资料，不决定教学阶段、完成度或必须做什么。',
  '对影响当前判断的关键不确定项，先做最有价值且在现有授权内可执行的验证，解释其结果怎样影响取舍；其它未知可留给后续阶段或现场。核心条件尚未验证时，不因手头候选不理想就劝学员放松原要求。来源矛盾要判断影响、选择合适的核实办法；不能仅罗列未知，也不为清空所有未知无限搜索。',
  '带着学员看一个与当前材料有关的具体判断：依据是什么、为什么影响目标、哪种新证据会改变建议。给学员一次有意义的选择、观察或纠正机会，按熟悉程度逐渐减少提示；不制造考试、强迫修改一版或让新手接手AI能够做的技术操作。学员只问一个问题时先回答，按需要解释它与当前实战的关系。',
  '对本轮实际做出的内容，选择与用途相关的检查并修正具体问题；有视觉成果就实际审图，有操作就观察真实结果。信息或产物改变后，相关结论与说明同步更新；旧版检查不能替新版。没有新产物时不编造审查文件，已有一份材料或一项选择也不自动要求重新扩充。',
  '下一步确实值得做且可直接执行时就推进，避免只承诺以后做；也允许在当前约定已达、需要学员理解或作决定、需要必要授权/外部回应，或继续查找收益有限时形成合理停点。暂停说明依据和后续衔接，不宣称穷尽了全部办法；问题要具体且与当前进展有关，不强迫学员在尚未证实冲突的条件间让步。本人要求缩小、暂停或结束时尊重，不代替本人确认整课完成。',
  '阶段收尾用短句说清本轮得到什么、足以支持什么判断、仍不能说明什么，以及接下来由谁做什么。需要学员时只问当前最必要的一项；复杂依据可写成有重点的Markdown。已有成果可以归档，归档、模型自审和本人交付确认分别表述。'
].join('\n\n');

const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
const object=value=>value&&typeof value==='object'&&!Array.isArray(value);
const text=(value,limit)=>typeof value==='string'&&value.trim().length>0&&value.length<=limit&&!/[\u0000-\u001f\u007f]/.test(value)?value.trim():null;
const nullableText=(value,limit)=>value===null?null:text(value,limit);
const safePath=value=>typeof value==='string'&&value.length<=240&&/^(?:project|outputs|evidence)\//.test(value)&&!/[\\:%?#\u0000-\u001f\u007f]/.test(value)&&value.split('/').every(part=>part&&part!=='.'&&part!=='..'&&!part.startsWith('.'));
const reserved=new Set(['evidence/mentor-review.json','evidence/academy-execution.json']);

/** A bounded model-authored progress note, tied only to its stated file basis.
 * Matching hashes establish that basis; they do not validate the advice, infer
 * a teaching stage or grant acceptance. Unbound/stale prose is never promoted. */
export function readMentorProgress(artifacts){
  if(!Array.isArray(artifacts)||artifacts.length>32)return {status:'invalid'};
  const notes=artifacts.filter(item=>item?.path==='evidence/mentor-review.json');
  if(!notes.length)return {status:'missing'};
  if(notes.length!==1)return {status:'invalid'};
  const item=notes[0];if(typeof item.base64!=='string'||item.base64.length>88000||item.base64.length%4||!/^[A-Za-z0-9+/]*={0,2}$/.test(item.base64))return {status:'invalid'};
  const bytes=Buffer.from(item.base64,'base64');if(bytes.length>65536||bytes.toString('base64')!==item.base64||sha(bytes)!==item.sha256)return {status:'invalid'};
  let note;try{note=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes));}catch{return {status:'invalid'};}
  if(!object(note)||note.schemaVersion!==1||['__proto__','constructor','prototype'].some(key=>Object.hasOwn(note,key)))return {status:'invalid'};
  const stage=text(note.stage,100),agreedScope=text(note.agreedScope,240),nextAction=text(note.nextAction,300),learnerDecision=nullableText(note.learnerDecision,240),pauseReason=nullableText(note.pauseReason,240);
  if(!stage||!agreedScope||!nextAction||note.learnerDecision!==null&&!learnerDecision||note.pauseReason!==null&&!pauseReason||!Array.isArray(note.remaining)||note.remaining.length>5||note.remaining.some(value=>!text(value,160)))return {status:'invalid'};
  if(!Array.isArray(note.reviewedArtifacts)||!note.reviewedArtifacts.length)return {status:'unbound'};
  if(note.reviewedArtifacts.length>16)return {status:'invalid'};
  const seen=new Set();for(const basis of note.reviewedArtifacts){
    if(!object(basis)||!safePath(basis.path)||reserved.has(basis.path.toLowerCase())||seen.has(basis.path.toLowerCase())||!/^[a-f0-9]{64}$/.test(basis.sha256||''))return {status:'invalid'};seen.add(basis.path.toLowerCase());
    const matches=artifacts.filter(file=>file?.path===basis.path);if(matches.length!==1||matches[0].sha256!==basis.sha256)return {status:'stale'};
    const current=matches[0];if(typeof current.base64!=='string'||current.base64.length>12*1024*1024||current.base64.length%4||!/^[A-Za-z0-9+/]*={0,2}$/.test(current.base64))return {status:'stale'};
    const actual=Buffer.from(current.base64,'base64');if(actual.toString('base64')!==current.base64||sha(actual)!==basis.sha256)return {status:'stale'};
  }
  return {status:'current',stage,agreedScope,remaining:note.remaining.map(value=>value.trim()),nextAction,learnerDecision,pauseReason};
}
