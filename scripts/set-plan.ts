// 결제를 확인한 계정의 플랜을 바꾼다. 그로블 주문의 "가입 이메일" 답변을 보고 실행한다.
//
//   npm run plan -- someone@example.com          → 유료로
//   npm run plan -- someone@example.com free     → 무료로 되돌리기
import { db } from '../server/db.js';

const [email, plan = 'paid'] = process.argv.slice(2);
if (!email || !['paid', 'free'].includes(plan)) {
  console.error('사용법: npm run plan -- <가입 이메일> [paid|free]');
  process.exit(1);
}

const { data, error } = await db().from('profiles').update({ plan }).ilike('email', email.trim()).select('email, plan');
if (error) throw error;
if (!data?.length) {
  console.error(`${email}로 가입한 계정이 없습니다. 사이트에 한 번 로그인한 뒤에 계정이 만들어집니다.`);
  process.exit(1);
}
console.log(`${data[0].email} → ${data[0].plan === 'paid' ? '유료' : '무료'}`);
