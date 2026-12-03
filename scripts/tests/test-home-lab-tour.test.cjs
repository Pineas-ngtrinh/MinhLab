const {test}=require('node:test');const assert=require('node:assert/strict');
require('../lib/register-typescript.cjs');require.extensions['.tsx']=require.extensions['.ts'];
const React=require('react');const {renderToStaticMarkup}=require('react-dom/server');
const {HomeLabTeaser}=require('../../src/components/home/HomeLabTeaser.tsx');
test('the home lab picture and existing CTA both link to the real tour page',()=>{
 const html=renderToStaticMarkup(React.createElement(HomeLabTeaser));
 const links=[...html.matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a>/g)];
 const tourLinks=links.filter(([,attrs])=>/href="\/phong-lab"/.test(attrs));
 assert.equal(tourLinks.length,2);
 const picture=tourLinks.find(([, ,body])=>body.includes('<img'));
 assert(picture,'The picture must be inside a real anchor, usable with keyboard and normal navigation.');
 assert(picture[1].includes('aria-label="Mở tour phòng lab MinhLab"'));
 assert(picture[2].includes('Vào tour phòng lab'));
 assert(!picture[2].includes('<a '),'No nested links.');
});
