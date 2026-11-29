// 메일 설정이 맞는지 테스트 메일을 한 통 보낸다.
//
//   npm run mail:test -- someone@example.com
import { APP_NAME } from '../shared/constants.js';
import { sendEmail } from '../server/notify.js';

const [to] = process.argv.slice(2);
if (!to) {
  console.error('사용법: npm run mail:test -- <받을 이메일>');
  process.exit(1);
}

const sent = await sendEmail(to, `[${APP_NAME}] 테스트 메일`, ['메일 알림 설정이 정상입니다.']);
console.log(sent ? `${to}로 보냈습니다.` : '보내지 못했습니다. 위의 오류와 .env의 SMTP_HOST·SMTP_USER·SMTP_PASSWORD를 확인해 주세요.');
process.exit(sent ? 0 : 1);
