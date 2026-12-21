const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const videos = require('./scenes.js');
const OUT = path.join(__dirname, 'frames');
fs.mkdirSync(OUT, { recursive: true });
const F = '/home/user/LIGNEE/polices/';
const du = f => 'data:'+({'.woff2':'font/woff2','.png':'image/png','.webp':'image/webp'})[path.extname(f)]+';base64,'+fs.readFileSync(f).toString('base64');
const esc = s => (s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/\n/g, '<br>');

const css = `
@font-face{font-family:C;src:url(${du(F+'cormorant-garamond.woff2')})}
@font-face{font-family:CI;src:url(${du(F+'cormorant-garamond-italique.woff2')})}
@font-face{font-family:I;src:url(${du(F+'inter.woff2')})}
*{margin:0;padding:0;box-sizing:border-box}
html,body{width:1080px;height:1920px;background:transparent;overflow:hidden}
.wrap{position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;text-align:center;color:#FBF9F4}
.ov{justify-content:flex-end;padding:0 90px 520px;background:linear-gradient(to bottom,rgba(11,18,32,.35) 0%,rgba(11,18,32,0) 25%,rgba(11,18,32,.18) 42%,rgba(11,18,32,.68) 60%,rgba(11,18,32,.78) 100%)}
.top{font:400 italic 64px/1.15 CI;opacity:.95;margin-bottom:12px;text-shadow:0 2px 18px rgba(0,0,0,.5)}
.big{font:500 96px/1.08 C;text-shadow:0 3px 24px rgba(0,0,0,.55)}
.small{font:400 38px/1.4 I;margin-top:28px;opacity:.92;text-shadow:0 2px 12px rgba(0,0,0,.6)}
.step{width:104px;height:104px;border:2px solid #C29A72;border-radius:50%;font:500 60px/100px C;color:#C29A72;margin-bottom:34px;background:rgba(11,18,32,.35)}
.brand{position:absolute;top:150px;left:0;right:0;text-align:center;font:500 34px I;letter-spacing:.42em;color:#FBF9F4;opacity:.85;text-shadow:0 2px 10px rgba(0,0,0,.5)}
.ph{background:#F5F1E8;color:#1B2A41;justify-content:flex-start;padding-top:300px}
.card{width:860px;height:860px;border-radius:10px;overflow:hidden;box-shadow:0 30px 70px rgba(27,42,65,.22)}
.card img{width:100%;height:100%;object-fit:cover}
.ill{font:400 24px I;color:#5B6472;margin-top:16px;letter-spacing:.02em}
.ph .kicker{font:500 30px I;letter-spacing:.22em;text-transform:uppercase;color:#B97D55;margin-top:56px}
.ph .big{color:#1B2A41;text-shadow:none;margin-top:22px;font-size:84px}
.ph .small{color:#5B6472;text-shadow:none}
.ph .price{font:500 120px/1 C;color:#1B2A41;margin-top:26px}
.ph .num{position:absolute;top:258px;left:138px;width:86px;height:86px;border-radius:50%;background:#1B2A41;color:#F5F1E8;font:500 48px/86px C}
.ph .brand{color:#1B2A41;top:120px;text-shadow:none;opacity:.7;font-size:28px}
.end{background:radial-gradient(circle at 50% 38%,#25344D 0%,#1B2A41 45%,#0B1220 100%);justify-content:center;padding-bottom:120px}
.end img{width:250px;margin-bottom:70px}
.end .big{font-size:96px;text-shadow:none}
.end .line{width:120px;height:2px;background:#C29A72;margin:64px auto 54px}
.end .site{font:500 54px I;letter-spacing:.04em}
.end .bio{font:400 34px I;color:#C29A72;margin-top:22px}
.end .tag{font:400 28px I;opacity:.75;margin-top:110px;letter-spacing:.06em}
`;

function html(s) {
  if (s.end) return `<div class="wrap end"><img src="${du('/home/user/LIGNEE/images/monogramme-or.png')}">
    <div class="big">${esc(s.big)}</div><div class="line"></div>
    <div class="site">maison-lignee.fr</div><div class="bio">Lien dans la bio</div>
    <div class="tag">Cousu à la main en France · Lignée</div></div>`;
  if (s.photo) return `<div class="wrap ph"><div class="brand">LIGNÉE</div>
    <div class="card"><img src="${du(s.photo)}"></div><div class="ill">Photo d'illustration</div>
    ${s.num ? `<div class="num">${s.num}</div>` : ''}
    ${s.step ? `<div class="num">${s.step}</div>` : ''}
    ${s.kicker ? `<div class="kicker">${esc(s.kicker)}</div>` : ''}
    ${s.price && !s.num ? '' : ''}
    <div class="${s.big.length < 8 ? 'price' : 'big'}">${esc(s.big)}</div>
    ${s.price ? `<div class="price" style="font-size:96px">${s.price}</div>` : ''}
    ${s.small ? `<div class="small">${esc(s.small)}</div>` : ''}</div>`;
  return `<div class="wrap ov"><div class="brand">LIGNÉE</div>
    ${s.step ? `<div class="step">${s.step}</div>` : ''}
    ${s.top ? `<div class="top">${esc(s.top)}</div>` : ''}
    <div class="big">${esc(s.big)}</div>
    ${s.small ? `<div class="small">${esc(s.small)}</div>` : ''}</div>`;
}

(async () => {
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 1080, height: 1920 } });
  for (const v of videos) for (let i = 0; i < v.scenes.length; i++) {
    const s = v.scenes[i];
    await p.setContent(`<!doctype html><html><head><meta charset="utf-8"><style>${css}</style></head><body>${html(s)}</body></html>`);
    await p.evaluate(() => document.fonts.ready);
    await p.waitForTimeout(150);
    await p.screenshot({ path: `${OUT}/${v.id}-${i}.png`, omitBackground: !s.photo && !s.end });
  }
  await b.close();
})();
