// "기출타임으로 보내기" 북마크. EBSi 기출문제 검색 결과 화면에서 누르면, 그 화면에 있는 시험지 PDF 경로를 모아
// 복사(→ 기출타임 앱에서 붙여넣기)하거나 이 브라우저에서 기출타임을 연다.
// - 사용자가 보고 있는 화면의 링크만 읽는다. EBSi 서버에 따로 요청하지 않는다.
// - EBSi는 로그인해야 내려받기를 허용하므로, 로그인하지 않은 화면에서는 동작하지 않는다 (loginTF).
// docs/DECISIONS.md "빠른 가져오기"

const SRC = String.raw`(function(APP){
var D=document;
if(typeof loginTF!=='undefined'&&String(loginTF)!=='true'){alert('EBSi에 로그인한 뒤 검색 결과 화면에서 다시 눌러 주세요.');return;}
var B='https://wdown.ebsi.co.kr/W61001/01exam',m={},n=0;
var re=/(https:\/\/wdown\.ebsi\.co\.kr\/[^'"\s<>]+?\.pdf)|['"](\/\d{8}\/[A-Za-z0-9_\/-]+?\.pdf)['"]/g;
function txt(e){return e?(e.innerText||e.textContent||'').replace(/\s+/g,' ').trim().slice(0,90):'';}
D.querySelectorAll('[onclick],a[href],button').forEach(function(el){
var s=(el.getAttribute('onclick')||'')+' '+(el.getAttribute('href')||''),r;re.lastIndex=0;
while((r=re.exec(s))){var u=r[1]||B+r[2];if(!m[u]){var img=el.querySelector&&el.querySelector('img');m[u]={u:u,t:(txt(el)||el.title||(img&&img.alt)||'').slice(0,20),r:txt(el.closest('tr,li,dl'))};n++;}}
});
if(!n){alert('이 화면에서 시험지 PDF를 찾지 못했습니다. EBSi 기출문제 검색 결과가 보이는 화면에서 눌러 주세요.');return;}
var items=Object.keys(m).map(function(k){return m[k];});
var text='기출타임 '+JSON.stringify({v:1,items:items});
var old=D.getElementById('ttay-send');if(old)old.remove();
var box=D.createElement('div');box.id='ttay-send';
box.style.cssText='position:fixed;z-index:2147483647;left:50%;top:20px;transform:translateX(-50%);width:min(92vw,420px);background:#1b1e26;color:#fff;border-radius:16px;padding:18px;font:16px/1.5 -apple-system,sans-serif;box-shadow:0 10px 40px rgba(0,0,0,.5)';
function btn(label,bg,fn){var b=D.createElement('button');b.textContent=label;b.style.cssText='display:block;width:100%;min-height:48px;margin-top:10px;border:0;border-radius:12px;font:600 16px -apple-system,sans-serif;color:'+(bg?'#062a1e':'#fff')+';background:'+(bg||'#2c3240');b.onclick=fn;box.appendChild(b);return b;}
var h=D.createElement('div');h.innerHTML='<b>기출타임으로 보내기</b><br>시험지 자료 '+n+'개를 찾았습니다.';box.appendChild(h);
var msg=D.createElement('div');msg.style.cssText='margin-top:8px;color:#8fe0c0;font-size:14px';
var c=btn('복사하기 (기출타임 앱에서 붙여넣기)','#4fd1a5',function(){
function done(){msg.textContent='복사했습니다. 기출타임 → EBSi 기출 찾기 → [붙여넣기]를 누르세요.';}
if(navigator.clipboard&&navigator.clipboard.writeText){navigator.clipboard.writeText(text).then(done,fallback);}else{fallback();}
function fallback(){var ta=D.createElement('textarea');ta.value=text;box.appendChild(ta);ta.select();try{D.execCommand('copy');done();}catch(e){msg.textContent='길게 눌러 전체 선택 후 복사하세요.';}}
});
btn('이 브라우저에서 기출타임 열기','',function(){window.open(APP+'ebsi'+String.fromCharCode(35)+'import='+encodeURIComponent(JSON.stringify({v:1,items:items})),'_blank');});
btn('닫기','',function(){box.remove();});
box.appendChild(msg);D.body.appendChild(box);
})`;

/** 북마크 주소 (javascript:…). 앱 주소를 넣어 만든다. */
export function bookmarkletUrl(appUrl: string): string {
  return 'javascript:' + encodeURIComponent(`${SRC}(${JSON.stringify(appUrl)});void 0`);
}

/** 테스트·디버깅용 원본 */
export function bookmarkletSource(appUrl: string): string {
  return `${SRC}(${JSON.stringify(appUrl)})`;
}
