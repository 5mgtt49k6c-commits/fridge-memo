const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { randomUUID } = require('node:crypto');

const port = process.env.PORT || 3000;
const dataFile = path.join(__dirname, 'data.json');
const html = fs.readFileSync(path.join(__dirname, 'public', 'index.html'), 'utf8');
const css = fs.readFileSync(path.join(__dirname, 'public', 'style.css'), 'utf8');

// 保存した食材を読み込む
function loadFoods() {
  if (!fs.existsSync(dataFile)) return [];
  return JSON.parse(fs.readFileSync(dataFile, 'utf8'));
}

function saveFoods(foods) {
  fs.writeFileSync(dataFile, JSON.stringify(foods, null, 2));
}

// 日本の日付を取得し、賞味期限までの日数を求める
function today() {
  return new Date(Date.now() + 9 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

function daysLeft(date) {
  return (Date.parse(date) - Date.parse(today())) / (24 * 60 * 60 * 1000);
}

// 入力された文字をHTMLとして実行させない
function escapeHtml(value) {
  return String(value).replaceAll('&', '&amp;').replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;').replaceAll('"', '&quot;').replaceAll("'", '&#39;');
}

function validDate(date) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return false;
  const time = Date.parse(date);
  return Number.isFinite(time) && new Date(time).toISOString().slice(0, 10) === date;
}

// 食材ごとに残り日数と色を決める
function foodCard(food) {
  const days = daysLeft(food.date);
  let status = 'safe';
  let message = `あと${days}日`;
  if (days < 0) {
    status = 'expired';
    message = `${-days}日超過`;
  } else if (days === 0) {
    status = 'expired';
    message = '今日まで';
  } else if (days <= 3) {
    status = 'soon';
  }
  return `<article class="food ${status}">
    <div><h3>${escapeHtml(food.name)}</h3><p>賞味期限：${escapeHtml(food.date)}</p></div>
    <div class="food-actions"><span class="status">${message}</span>
      <form action="/delete" method="post">
        <input type="hidden" name="id" value="${escapeHtml(food.id)}">
        <button class="delete" type="submit">削除</button>
      </form>
    </div>
  </article>`;
}

// 一覧ページをサーバー側で作成する
function showPage(res, error = '', statusCode = 200) {
  const foods = loadFoods();
  foods.sort((a, b) => a.date.localeCompare(b.date));
  const cards = foods.map(foodCard).join('') || '<p class="empty">食材はまだ登録されていません</p>';
  const page = html.replace('<!-- TODAY -->', today())
    .replace('<!-- COUNT -->', String(foods.length))
    .replace('<!-- ERROR -->', error ? `<p class="error" role="alert">${escapeHtml(error)}</p>` : '')
    .replace('<!-- FOODS -->', () => cards);
  res.writeHead(statusCode, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(page);
}

function redirect(res) {
  res.writeHead(303, { Location: '/' });
  res.end();
}

const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://localhost');
  if (req.method === 'GET' && url.pathname === '/') {
    showPage(res);
  } else if (req.method === 'GET' && url.pathname === '/style.css') {
    res.writeHead(200, { 'Content-Type': 'text/css; charset=utf-8' });
    res.end(css);
  } else if (req.method === 'POST' && (url.pathname === '/add' || url.pathname === '/delete')) {
    // フォームから送られてきたデータを受け取る
    let body = '';
    req.on('data', chunk => {
      body += chunk;
      if (body.length > 10000) req.destroy();
    });
    req.on('end', () => {
      const form = new URLSearchParams(body);
      const foods = loadFoods();
      if (url.pathname === '/add') {
        const name = (form.get('name') || '').trim();
        const date = form.get('date') || '';
        if (!name || name.length > 50 || !validDate(date)) {
          showPage(res, '食材名と正しい賞味期限を入力してください', 400);
          return;
        }
        foods.push({ id: randomUUID(), name, date });
        saveFoods(foods);
      } else {
        const id = form.get('id');
        saveFoods(foods.filter(food => food.id !== id));
      }
      redirect(res);
    });
  } else {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('ページが見つかりません');
  }
});

server.listen(port, '0.0.0.0', () => {
  console.log(`冷蔵庫メモ：http://localhost:${port}`);
});
