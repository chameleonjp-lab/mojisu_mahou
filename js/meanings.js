const lines = {
  en: "O sparks|Light the dark|Silver wind crossing the night|Wake the sleeping thunder|Gather at my fingertips|Promised star|Ring the evening bell|Ancient voice in moonshade|Call the lost sky by name|Stars, descend upon this land|Ring the forgotten tower bell|Open the night with my staff",
  es: "Chispas|Ilumina la oscuridad|Viento de plata de la noche|Despierta el trueno dormido|Reuníos en mis dedos|Estrella prometida|Haz sonar la campana|Voz antigua bajo la luna|Nombra el cielo perdido|Estrellas, descended|Toca la campana olvidada|Abre la noche con mi vara",
  "pt-BR":
    "Centelhas|Ilumina a escuridão|Vento prateado da noite|Acorda o trovão adormecido|Reúnam-se nos meus dedos|Estrela prometida|Toca o sino da noite|Voz antiga ao luar|Chama o céu perdido|Estrelas, desçam à terra|Toca o sino esquecido|Abre a noite com meu cajado",
  "zh-Hans":
    "火花啊|照亮黑暗|穿过夜空的银风啊|唤醒沉睡的雷霆|聚于我指尖|约定之星|敲响夜钟|月影中沉睡的古老声音|呼唤失落天空之名|万千星辰降临此地|敲响被遗忘的古塔之钟|从杖尖劈开黑夜",
  "zh-Hant":
    "火花啊|照亮黑暗|穿過夜空的銀風啊|喚醒沉睡的雷霆|聚於我指尖|約定之星|敲響夜鐘|月影中沉睡的古老聲音|呼喚失落天空之名|萬千星辰降臨此地|敲響被遺忘的古塔之鐘|從杖尖劈開黑夜",
  fr: "Étincelles|Éclaire les ténèbres|Vent argenté de la nuit|Éveille le tonnerre endormi|Rejoignez mes doigts|Étoile promise|Sonne la cloche du soir|Ancienne voix sous la lune|Nomme le ciel perdu|Étoiles, descendez ici|Sonne la cloche oubliée|Ouvre la nuit de mon bâton",
  de: "Ihr Funken|Erhelle die Nacht|Silberwind am Nachthimmel|Wecke den schlafenden Donner|Sammelt euch an meinen Fingern|Verheißener Stern|Läute die Nachtglocke|Alte Stimme im Mondschatten|Rufe den verlorenen Himmel|Sterne, fallt zur Erde|Läute die vergessene Turmglocke|Spalte die Nacht mit meinem Stab",
  ko: "불꽃이여|어둠을 밝혀라|밤하늘을 건너는 은빛 바람이여|잠든 천둥을 깨워라|내 손끝에 모여라|약속의 별이여|밤의 종을 울려라|달그늘에 잠든 옛 목소리여|잃어버린 하늘의 이름을 불러라|수천의 별이여 이 땅에 내려라|잊힌 탑의 종을 울려라|이 지팡이로 밤을 갈라라",
  ru: "Искры|Освети тьму|Серебряный ветер ночи|Разбуди спящий гром|Соберитесь на кончиках пальцев|Звезда обета|Ударь в ночной колокол|Древний голос в тени луны|Назови утраченное небо|Звёзды, падите на землю|Ударь в колокол забытой башни|Рассеки ночь посохом",
  it: "Scintille|Rischiara il buio|Vento argenteo della notte|Sveglia il tuono dormiente|Raccoglietevi sulle mie dita|Stella promessa|Suona la campana notturna|Antica voce al chiaro di luna|Chiama il cielo perduto|Stelle, scendete sulla terra|Suona la campana dimenticata|Apri la notte col bastone",
  id: "Percikan api|Terangi kegelapan|Angin perak di langit malam|Bangunkan guntur yang tidur|Berkumpul di ujung jariku|Bintang janji|Bunyikan lonceng malam|Suara kuno di bayang bulan|Panggil nama langit yang hilang|Bintang, turun ke bumi|Bunyikan lonceng menara terlupa|Belah malam dengan tongkatku",
  tr: "Kıvılcımlar|Karanlığı aydınlat|Geceyi aşan gümüş rüzgâr|Uyuyan gök gürültüsünü uyandır|Parmak uçlarımda toplan|Vaat edilen yıldız|Gece çanını çal|Ay gölgesindeki eski ses|Kayıp göğün adını söyle|Yıldızlar yeryüzüne inin|Unutulan kulenin çanını çal|Asamla geceyi yar",
  vi: "Hỡi tàn lửa|Soi sáng bóng tối|Gió bạc băng qua trời đêm|Đánh thức sấm đang ngủ|Tụ về đầu ngón tay ta|Ngôi sao hẹn ước|Gióng chuông đêm|Tiếng cổ xưa trong bóng trăng|Gọi tên bầu trời đã mất|Ngàn sao hãy rơi xuống đây|Gióng chuông tòa tháp bị quên|Xé màn đêm bằng đầu trượng",
  th: "ประกายไฟเอ๋ย|ส่องความมืด|สายลมเงินข้ามฟ้ายามคืน|ปลุกสายฟ้าที่หลับใหล|มารวมที่ปลายนิ้ว|ดวงดาวแห่งสัญญา|จงตีระฆังราตรี|เสียงโบราณในเงาจันทร์|เรียกนามฟ้าที่สูญหาย|หมู่ดาวจงหล่นสู่พื้นดิน|จงตีระฆังหอที่ถูกลืม|จงแหวกราตรีด้วยปลายคทา",
};
export const meaning = (lang, id) => lines[lang]?.split("|")[id] || "";
