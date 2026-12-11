export type Game = { slug: string; name: string; description: string; category: string };

export const categories = [
  { id: "3d", name: "3D" },
  { id: "puzzle", name: "パズル" },
  { id: "brain", name: "頭を使う" },
  { id: "escape", name: "脱出ゲーム" },
  { id: "speed", name: "反射・スピード" },
  { id: "play", name: "ひと息つく" },
];

export const games: Game[] = [
  { slug: "circuit", category: "3d", name: "サンセット・サーキット", description: "夕暮れの海沿いコースで、CPU 3台と3周のレース。ドリフトでブーストをためて抜き去る" },
  { slug: "island", category: "3d", name: "ひかりの島", description: "島を歩いて、跳んで、滑空して、泳いで。どこへでも行ける島で光のかけら30個を探す" },
  { slug: "sands", category: "3d", name: "すなの大地", description: "崩れて流れる砂の大地を掘って、お宝24個を探す。集めて作って建て、夜の影と戦い、集落で交換し、畑を育て、地下の通路を探検する" },
  { slug: "g2048", category: "puzzle", name: "2048", description: "同じ数字をぶつけて合わせ、2048を作る" },
  { slug: "slide", category: "puzzle", name: "スライドパズル", description: "1から15のタイルを動かして順番に並べる" },
  { slug: "lights", category: "puzzle", name: "ライトアウト", description: "5×5の明かりを全部消す。押すと上下左右も反転する" },
  { slug: "mines", category: "puzzle", name: "マインスイーパ", description: "地雷を避けて、9×9のマスを全部開く" },
  { slug: "beam", category: "puzzle", name: "光のみち", description: "鏡を回してレーザーを曲げ、すべての的に光を通す。全30ステージ" },
  { slug: "onestroke", category: "puzzle", name: "ひと筆ぬり", description: "スタートからなぞって、全部のマスを一度ずつ通る。盤面は毎回ちがう" },
  { slug: "memory", category: "brain", name: "神経衰弱", description: "絵柄のペアを少ない手数で揃える" },
  { slug: "math", category: "brain", name: "暗算チャレンジ", description: "60秒でいくつ解けるか。足し算、引き算、かけ算" },
  { slug: "guess", category: "brain", name: "数当て", description: "1から100の数字を、ヒントを頼りに当てる" },
  { slug: "sudoku", category: "brain", name: "数独", description: "1〜9の数字を、行・列・ブロックに重ならないように埋める。メモ機能付き" },
  { slug: "reversi", category: "brain", name: "リバーシ", description: "石をはさんで裏返す陣取り。3段階の強さのCPUと対戦" },
  { slug: "crossword", category: "brain", name: "クロスワード", description: "カギをヒントに、ひらがなでマスを埋める。全8問" },
  { slug: "tictactoe", category: "brain", name: "三目並べ", description: "CPUと対戦。かなり強いので、引き分けが目標" },
  { slug: "escape-easy", category: "escape", name: "リビングからの脱出(初級)", description: "家のリビングに閉じこめられた。家具を調べ、鍵と暗号を見つけて玄関から出る" },
  { slug: "escape-normal", category: "escape", name: "キッチンとダイニングからの脱出(中級)", description: "冷蔵庫、流し、換気扇、カレンダー。2つの部屋の手がかりをつなげて出口を開ける" },
  { slug: "escape-hard", category: "escape", name: "古い一軒家からの脱出(上級)", description: "電気の止まった一軒家。寝室・洗面所・書斎・廊下を行き来し、鍵と暗証番号で玄関を開ける" },
  { slug: "reaction", category: "speed", name: "反応速度テスト", description: "色が変わった瞬間にクリックして、ミリ秒で測る" },
  { slug: "whack", category: "speed", name: "もぐらたたき", description: "出てきたもぐらを30秒でできるだけたたく" },
  { slug: "color", category: "speed", name: "色当てチャレンジ", description: "文字の意味ではなく、文字の色を答える" },
  { slug: "typing", category: "speed", name: "タイピング", description: "英単語を60秒でいくつ打てるか" },
  { slug: "orbit", category: "speed", name: "軌道ジャンプ", description: "惑星のまわりを回る光を、タップで次の惑星へ飛ばす。隕石に注意" },
  { slug: "snake", category: "play", name: "スネーク", description: "エサを食べて伸びるヘビを操作する" },
  { slug: "janken", category: "play", name: "じゃんけん", description: "CPUと勝負して、連勝記録をのばす" },
];
