// 화면에서 쓰는 클래스만 뽑아 public/vendor/tailwind.css를 만든다: npm run css
module.exports = { content: ['./public/*.html', './public/*.js', './src/board/*.js'], theme: { extend: {} } };
