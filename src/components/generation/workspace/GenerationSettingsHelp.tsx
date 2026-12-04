export function GenerationSettingsHelp() {
  return (
    <section id="generation-settings-reference" tabIndex={-1} aria-labelledby="generation-help-title">
      <h3 id="generation-help-title">設定項目リファレンス</h3>
      <details>
        <summary>Profile・テーマ・部屋数</summary>
        <p>
          Profileは再利用できる生成条件です。Dungeon Themeは候補となる素材を絞り、
          Room Themeは部屋の用途と配置できるPieceや必須コンテンツを決めます。
          たとえば必須のRoom Themeを設定する場合は、適格なPieceも用意します。
        </p>
        <p>
          部屋数は1〜200、マップの各辺は1〜512セルです。
          選べる部屋数は必須部屋や配置制約によって狭まります。
          床セル総数には通路を含みません。
        </p>
      </details>
      <details>
        <summary>接続・配置・通路</summary>
        <p>
          Topologyは一本道や分岐など、つながり方の好みです。
          追加接続は全室をつなぐための接続に足す本数で、ループを作るときに使います。
          最大次数は1部屋が持てる論理接続数の上限です。実際に使える接続口
          （Connector）はPieceの定義や向きに依存します。
        </p>
        <p>
          部屋の間隔が0なら床セルの重なりだけを禁止し、1なら辺の隣接も禁止します。
          通路の合流を許すと複数の接続がセルを共有でき、通路セル総数では共有セルを1回数えます。
        </p>
      </details>
      <details>
        <summary>重み・Faction・Encounter・Entity</summary>
        <p>
          重みは条件に合った候補の相対的な選ばれやすさです。0は抽選対象から外す指定で、
          重みを増やしても結果の出現率は保証されません。必須条件は別に設定します。
        </p>
        <p>
          Factionを有効にすると勢力の支配領域を作ります。未支配や係争の許可も設定できます。
          Encounterは部屋に遭遇テンプレートを選ぶ処理です。Encounter確率は0〜1で、
          0.5は候補選択を試みる確率であり、遭遇が成立する割合は素材や制約によって変わります。
          Entityは実際に配置するモンスターや宝物などで、必要なContent定義と数量条件を確認します。
        </p>
      </details>
      <details>
        <summary>シード・Recipe・Snapshot・探索上限</summary>
        <p>
          シードを空欄にすると事前検証時に生成します。同じ結果の再現には、
          シードと素材をまとめて保存するRecipeを使います。
          SnapshotはRecipeに入った素材の写しで20 MiB、Recipe JSONは32 MiBまでです。
          Recipeを手で編集するとFingerprintの検証に失敗することがあります。
        </p>
        <p>
          Workは探索処理量の上限です。表示される消費量は時間や完成率を表しません。
          再試行の上限を設定すると、各工程が候補を探し直す回数を制限できます。
          事前検証で入力が使えると分かっても、探索の成功までは保証されません。
        </p>
      </details>
    </section>
  );
}
