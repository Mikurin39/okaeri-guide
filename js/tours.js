/* ツアーごとの説明（ガイド向け）。時間・年齢・集合場所は core.js */
window.TOURS_TEXT = {
  izakaya: { kind: "bar", area: { ja: "新宿", en: "Shinjuku" }, max: 12,
    lead: { ja: "思い出横丁の焼き鳥からゴールデン街の小さなバーまで、夜の新宿をお客さまと歩きます。", en: "Walk guests through Shinjuku at night, from yakitori in Omoide Yokocho to a tiny bar in Golden Gai." },
    flow: { ja: [["18:00","思い出横丁","お出迎え。居酒屋で料理と最初の1杯"],["18:50","3Dの猫とゴジラ","歩きながら写真を撮る"],["19:05","歌舞伎町","居酒屋で夕食。料理を分け合う"],["20:05","花園神社","お参りのしかたを紹介"],["20:20","ゴールデン街","小さなバーで2杯目。21:00に解散"]],
            en: [["18:00","Omoide Yokocho","Meet guests, then food and the first drink at an izakaya"],["18:50","3D cat and Godzilla","Photos along the way"],["19:05","Kabukicho","Dinner at an izakaya with dishes to share"],["20:05","Hanazono Shrine","Show guests how to pray"],["20:20","Golden Gai","Second drink at a tiny bar. The tour ends at 21:00"]] },
    note: { ja: "歩く距離は約2km。お客さまが12名の回も、ガイド1名で担当します。ゴールデン街のほとんどのバーは、店内の撮影ができません。", en: "About 2 km on foot. One guide leads the tour, even with 12 guests. Most Golden Gai bars do not allow photos inside." } },
  shibuya: { kind: "bar", area: { ja: "渋谷", en: "Shibuya" }, max: 10,
    lead: { ja: "スクランブル交差点を上から眺めて、ハチ公の話をして、横丁で夕食と1杯を楽しむ回です。", en: "See the Scramble Crossing from above, tell Hachiko's story, then enjoy dinner and a drink in the yokocho." },
    flow: { ja: [["17:30","壁画「明日の神話」","お出迎え。交差点を見下ろす"],["17:50","ハチ公と交差点","ハチ公の話をして、一緒に渡る"],["18:10","センター街","途中でたこ焼き"],["18:35","渋谷横丁","料理をシェアして夕食"],["19:35","ミヤシタパーク","屋上を少し散歩"],["19:55","のんべい横丁","小さなバーへ。20:40に解散"]],
            en: [["17:30","\"Myth of Tomorrow\" mural","Meet guests and look down on the crossing"],["17:50","Hachiko and the crossing","Tell the story and cross together"],["18:10","Center Gai","Takoyaki on the way"],["18:35","Shibuya Yokocho","Shared dinner plates"],["19:35","Miyashita Park","A short rooftop walk"],["19:55","Nonbei Yokocho","A small bar. The tour ends at 20:40"]] },
    note: { ja: "歩く距離は約2km。お客さまが7名以上の回はガイド2名で担当します。", en: "About 2 km on foot. Two guides work together for 7 guests or more." } },
  shimokita: { kind: "walk", area: { ja: "下北沢", en: "Shimokitazawa" }, max: 8,
    lead: { ja: "古着屋とレコード店をのぞいて、カレーを食べて、横丁のバーで終わる夕方のさんぽです。", en: "An evening stroll: vintage shops, a record store, a plate of curry and a bar in the alley." },
    flow: { ja: [["16:30","下北沢駅","中央口でお出迎え"],["16:35","古着屋の通り","2〜3軒をのぞく"],["17:20","レコード店","少しだけ立ち寄る"],["17:40","カレーの夕食","地元のお店で1皿"],["18:40","スズナリ横丁","小さなバーへ。19:30に解散"]],
            en: [["16:30","Shimokitazawa Station","Meet guests at the Central Exit"],["16:35","Vintage streets","Look around 2 or 3 shops"],["17:20","Record store","A short stop"],["17:40","Curry dinner","A plate at a local restaurant"],["18:40","Suzunari Yokocho","A small bar. The tour ends at 19:30"]] },
    note: { ja: "最後にバーへ入るため、20歳以上の方にお願いしています。7名以上の回はガイド2名です。", en: "Guides must be 20 or older because the tour ends in a bar. Two guides for 7 guests or more." } },
  shrine: { kind: "walk", area: { ja: "原宿・浅草", en: "Harajuku and Asakusa" }, max: 10,
    lead: { ja: "朝の明治神宮でお参りの作法を伝え、竹下通りでクレープ、銀座線で浅草へ向かいます。", en: "Show guests how to pray at Meiji Jingu, stop for a crepe in Takeshita Street, then ride to Asakusa." },
    flow: { ja: [["9:00","JR原宿駅","西口でお出迎え"],["9:05","明治神宮","大鳥居、酒樽、お参り、おみくじ"],["10:15","竹下通り","クレープを食べる"],["11:00","銀座線","表参道から浅草まで約32分"],["11:50","浅草寺","雷門、仲見世、本堂"],["12:50","浅草","ランチのお店を紹介。13:10に解散"]],
            en: [["9:00","JR Harajuku Station","Meet guests at the West Exit"],["9:05","Meiji Jingu","The torii, sake barrels, how to pray, omikuji"],["10:15","Takeshita Street","A crepe"],["11:00","Ginza Line","Omotesando to Asakusa, about 32 minutes"],["11:50","Senso-ji","Kaminarimon, Nakamise and the main hall"],["12:50","Asakusa","Suggest lunch places. The tour ends at 13:10"]] },
    note: { ja: "お酒のない回なので、18歳から担当できます。お客さまが9名以上の回はガイド2名で担当します。", en: "No alcohol on this tour, so guides can be 18 or older. Two guides work together for 9 guests or more." } }
};
