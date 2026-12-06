const copies = {
  ja: ["画像の保存と投稿", "結果画像を保存", "Xの投稿画面を開く", "保存した画像を添付してください。", "画像を用意できませんでした。本文を共有できます。", "自己ベスト更新"],
  en: ["Save image and post", "Save result image", "Open the X composer", "Attach the saved image to your post.", "Image unavailable. You can share the text.", "New personal best"],
  es: ["Guardar imagen y publicar", "Guardar imagen del resultado", "Abrir el editor de X", "Adjunta la imagen guardada.", "Imagen no disponible. Puedes compartir el texto.", "Nuevo récord personal"],
  "pt-BR": ["Salvar imagem e publicar", "Salvar imagem do resultado", "Abrir a janela de publicação do X", "Anexe a imagem salva.", "Imagem indisponível. Você pode compartilhar o texto.", "Novo recorde pessoal"],
  "zh-Hans": ["保存图片并发帖", "保存结果图片", "打开 X 发帖页面", "请附上已保存的图片。", "无法生成图片，仍可分享文字。", "刷新个人纪录"],
  "zh-Hant": ["儲存圖片並發文", "儲存結果圖片", "開啟 X 發文頁面", "請附上已儲存的圖片。", "無法產生圖片，仍可分享文字。", "刷新個人紀錄"],
  fr: ["Enregistrer et publier", "Enregistrer l’image du résultat", "Ouvrir la rédaction sur X", "Joignez l’image enregistrée.", "Image indisponible. Le texte reste partageable.", "Nouveau record personnel"],
  de: ["Bild speichern und posten", "Ergebnisbild speichern", "X-Editor öffnen", "Hänge das gespeicherte Bild an.", "Bild nicht verfügbar. Der Text kann geteilt werden.", "Neue persönliche Bestleistung"],
  ko: ["이미지 저장 및 게시", "결과 이미지 저장", "X 게시 화면 열기", "저장한 이미지를 첨부하세요.", "이미지를 생성하지 못했습니다. 텍스트는 공유할 수 있습니다.", "개인 최고 기록 갱신"],
  ru: ["Сохранить изображение и опубликовать", "Сохранить изображение результата", "Открыть редактор X", "Прикрепите сохранённое изображение.", "Изображение недоступно. Можно поделиться текстом.", "Новый личный рекорд"],
  it: ["Salva immagine e pubblica", "Salva l’immagine del risultato", "Apri la schermata di X", "Allega l’immagine salvata.", "Immagine non disponibile. Puoi condividere il testo.", "Nuovo record personale"],
  id: ["Simpan gambar dan unggah", "Simpan gambar hasil", "Buka penulis kiriman X", "Lampirkan gambar yang tersimpan.", "Gambar tidak tersedia. Teks masih dapat dibagikan.", "Rekor pribadi baru"],
  tr: ["Görseli kaydet ve paylaş", "Sonuç görselini kaydet", "X gönderi ekranını aç", "Kaydettiğin görseli ekle.", "Görsel hazırlanamadı. Metni paylaşabilirsin.", "Yeni kişisel rekor"],
  vi: ["Lưu ảnh và đăng", "Lưu ảnh kết quả", "Mở trình soạn bài đăng X", "Đính kèm ảnh đã lưu.", "Không tạo được ảnh. Bạn vẫn có thể chia sẻ văn bản.", "Kỷ lục cá nhân mới"],
  th: ["บันทึกภาพและโพสต์", "บันทึกภาพผลลัพธ์", "เปิดหน้าเขียนโพสต์ X", "แนบภาพที่บันทึกไว้", "สร้างภาพไม่ได้ แต่ยังแชร์ข้อความได้", "สถิติส่วนตัวใหม่"],
};
export const resultShareCopy = lang => copies[lang] || copies.en;

const ink = "#fff3df", gold = "#efc780", light = "#d8c8b4", muted = "#8d795e";
const sans = 'system-ui, "Hiragino Sans", "Noto Sans CJK JP", sans-serif';
const serif = 'Georgia, "Yu Mincho", "Hiragino Mincho ProN", serif';
const rune = '"Grimoire Mincho", "Yu Mincho", Georgia, "Noto Sans CJK JP", serif';
const width = 900, frame = 61, interior = width - frame * 2;

async function createResultPNG(view, portrait) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  const c = canvas.getContext("2d");
  if (!c) return null;

  const instructions = [];
  const font = (size, weight, family) => `${weight} ${size}px ${family}`;
  const words = typeof Intl.Segmenter === "function" ? new Intl.Segmenter(view.lang, {granularity:"word"}) : null;
  const graphemes = typeof Intl.Segmenter === "function" ? new Intl.Segmenter(view.lang, {granularity:"grapheme"}) : null;
  const parts = (segmenter, text) => segmenter ? [...segmenter.segment(text)].map(p => p.segment) : Array.from(text);
  function wrapped(text, max, size, weight, family) {
    c.font = font(size, weight, family);
    const lines = [];
    let line = "";
    const append = token => {
      if (!line && !token.trim()) return;
      if (line && c.measureText(line+token).width > max) {
        lines.push(line.trimEnd()); line = token.trimStart();
      } else line += token;
    };
    for (const token of parts(words, String(text))) {
      if (c.measureText(token).width <= max) append(token);
      else for (const letter of parts(graphemes, token)) append(letter);
    }
    if (line) lines.push(line.trimEnd());
    return lines;
  }
  function para(text, x, y, max, size, {weight=650, color=ink, family=sans, align="left"}={}) {
    const lines=wrapped(text, max, size, weight, family);
    const step = Math.ceil(size * 1.27);
    for (const line of lines) {
      const yy=y;
      instructions.push(() => {
        c.font = font(size, weight, family); c.fillStyle=color; c.textAlign=align;
        c.fillText(line, x, yy);
      });
      y+=step;
    }
    return y;
  }
  function separator(y, color="#cbad7560") {
    instructions.push(() => { c.fillStyle = color; c.fillRect(frame, y, interior, 1.5); });
  }

  let y = para(view.title, frame, 58, interior, 48, {weight:800, family:rune, color:"#ffe9bb"});
  separator(y+12, "#efc78090");
  y = para(view.waveLine, frame, y+29, interior, 27, {color:light});
  const heroTop = y+15;
  const extent = portrait ? 495 : interior;
  const digits=view.score.replace(/ pt$/, "");
  c.font=font(88,900,serif);
  const pointSize=Math.max(36, Math.min(88, Math.floor(88*(extent-62)/Math.max(1,c.measureText(digits).width))));
  c.font=font(pointSize,900,serif);
  const valueWidth=c.measureText(digits).width;
  const scoreY=heroTop+23;
  y=para(digits,frame,scoreY,extent-62,pointSize,{weight:900,family:serif});
  const unitSize=Math.round(pointSize*.45);
  const unitX=frame+Math.min(valueWidth,extent-62)+13;
  para("pt",unitX,scoreY+pointSize-unitSize,50,unitSize,{weight:800,family:serif});
  y=para(view.honor,frame,y+12,extent,50,{family:rune,color:gold,weight:700});
  y=para(view.outcome,frame,y+9,extent,29,{color:ink,weight:750});
  if (view.bestUpdated) y=para(view.bestUpdated,frame,y+8,extent,24,{color:gold,weight:800});
  if (portrait) {
    const maxWidth = 270, maxHeight = Math.max(272,y-heroTop), ratio = Math.min(maxWidth/portrait.width,maxHeight/portrait.height);
    const w=portrait.width*ratio,h=portrait.height*ratio;
    const x=width-frame-maxWidth+(maxWidth-w)/2, yy=heroTop+(maxHeight-h)/2;
    instructions.push(() => {
      const aura=c.createRadialGradient(x+w/2,yy+h*.55,5,x+w/2,yy+h*.55,Math.max(w,h)*.52);
      aura.addColorStop(0,"#a285684a"); aura.addColorStop(1,"#a2856800");
      c.fillStyle=aura;c.fillRect(x-24, yy, w+48, h);
      c.drawImage(portrait,x,yy,w,h);
    });
    y=Math.max(y,heroTop+maxHeight);
  }
  y+=28; separator(y); y+=25;

  for (const section of view.sections) {
    y=para(section.title,frame,y,interior,30,{weight:800,color:gold});
    y+=10;
    for (const [key,value] of section.rows) {
      const left=para(key,frame,y,interior-277,24,{color:light});
      const right=para(value,width-frame,y,255,26,{align:"right",weight:800});
      y=Math.max(left,right)+8; separator(y); y+=10;
    }
    y+=24;
  }
  y=para(view.chantTitle,frame,y,interior,30,{weight:800,color:gold});
  y+=8;
  for (const {japanese,meaning} of view.chants) {
    y=para(japanese,frame,y,interior,29,{color:ink,family:rune,weight:700});
    if (meaning) y=para(meaning,frame,y+2,interior,23,{color:light});
    y+=7;
  }
  if(view.tip) {
    y+=10; separator(y); y+=16;
    y=para(view.tip,frame+18,y,interior-18,23,{color:light});
  }
  canvas.height=y+55;
  const background=c.createLinearGradient(0,0,width,canvas.height);
  background.addColorStop(0,"#25253e"); background.addColorStop(.35,"#17182b");background.addColorStop(1,"#121327");
  c.fillStyle=background;c.fillRect(0,0,width,canvas.height);
  c.setLineDash([]);
  c.strokeStyle=muted;c.lineWidth=2;
  c.strokeRect(24,24,width-48,canvas.height-48);
  c.strokeStyle="#efc78076";c.lineWidth=1;
  c.strokeRect(31,31,width-62,canvas.height-62);
  c.textBaseline="top";
  for(const draw of instructions) draw();
  return new Promise(resolve=>canvas.toBlob(resolve,"image/png"));
}

export function createResultShare() {
  let current = null;
  function clear() {
    if(current?.download) URL.revokeObjectURL(current.download);
    current=null;
  }
  function prepare(view, portrait) {
    clear();
    const entry={...view, ready:false, nativeFailed:false, busy:false};
    current=entry;
    const c=resultShareCopy(view.lang);
    entry.downloadLink.hidden=true;
    (async()=>{
      if(document.fonts?.load) await document.fonts.load('700 44px "Grimoire Mincho"', view.title+view.honor).catch(()=>{});
      const blob = await createResultPNG(view,await portrait);
      if(current!==entry) return;
      if(!blob) throw new Error("PNG encoding failed");
      entry.download=URL.createObjectURL(blob);
      entry.file=typeof File==="function"?new File([blob],"mojisu-mahou-result.png",{type:"image/png"}):null;
      entry.downloadLink.href=entry.download;
      entry.downloadLink.hidden=false;
    })().catch(()=>{
      if(current!==entry) return;
      entry.hint.textContent=c[4];
    }).finally(()=>{
      if(current!==entry) return;
      entry.ready=true;
      entry.button.disabled=false;
      entry.button.removeAttribute("aria-busy");
    });
  }
  async function share() {
    const entry=current;
    if(!entry?.ready||entry.busy) return;
    const payload={files:[entry.file],text:entry.text,url:entry.url};
    let native=false;
    try{
      native=!entry.nativeFailed && entry.file && typeof navigator.share==="function" &&
        navigator.canShare?.({files:[entry.file]})===true && navigator.canShare(payload)===true;
    }catch {}
    if(native){
      entry.busy=true;
      try { await navigator.share(payload); return; }
      catch(e) {
        if(current===entry && e?.name!=="AbortError") {
          entry.nativeFailed=true;
          entry.details.open=true;
          entry.hint.textContent=resultShareCopy(entry.lang)[3];
        }
        return;
      }finally{entry.busy=false;}
    }
    entry.details.open=true;
    if(entry.download) {
      entry.hint.textContent=resultShareCopy(entry.lang)[3];
      entry.downloadLink.click();
    }
    window.open(entry.intent,"_blank","noopener,noreferrer");
  }
  return {clear, prepare, share};
}
