// Exact additive bridges admitted from reviewed source pairs.
export default {
  // CX work uses a separate notification channel. Both builds retain the original card and review readers.
  "src/app/api/admin/feedback/[id]/route.ts": {"previous": "602ac1876e1dfa54ce667578e05efa0794510b1640973f3c0f09d7469282b2e6", "current": "23da831ff78631f59d47593d6fcc84db081109d6c1ab7341ae005fbfa408538c"},
  "src/app/api/feedback/cx/route.ts": {"previous": null, "current": "fa1451476abba9fea9ade9c9a73bde3b8ce43e79bc668cb5369f720ec5ecc949"},
  "src/app/api/feishu/feedback-actions/route.ts": {"previous": "1cb7fcb4c6ea93057a0fa523e3472f9cb6154f99e8a2dbcef51090aacb7f510d", "current": "6f52a8c884fe87facf754e05c90939e0400db5b212d985b51bb4526836950d7c"},
  "src/lib/feedback/cx-work.ts": {"previous": null, "current": "c7461573497401cfcf884f5712a0b45f7c92b96944d566cc26b08dbb930c3b52"},
  "src/lib/feedback/lifecycle.ts": {"previous": "a9575f829d3396117aef2ce95069b86f6c11c0a04ca201db1b14836138a719ea", "current": "68688a5961f10bac68290277715e7608e6ad50a3313fe5e4c61c1753b79d930d"},
  "src/lib/feedback/notification.ts": {"previous": "f894c96386fc7da8e23b54d75c6d1101ce0769cb56998d34c0a91f00089d4ff0", "current": "b3962862d0d73c907f872bf5e793aa8962c45eeebb763eac4355a7338d6d9325"},
  "src/lib/loop/store.ts": {"previous": "60f7672deef3bec225a03ff8e0ee2ac962a0f5b390725d14619e5285e8965ca2", "current": "fd5d49ac171735eaf7ceda2a29540cc1f3cb8e6400ed7714772643073f6f8fa9"},
  "src/lib/loop/schedule.ts": {"previous": "ab42ca288aa8e79ab86a8e862e291692cb49f1f6da66e094a253b2d3a930c784", "current": "3ab4e8e4b786e1bcb62b38735cdec6ae414686f269fb90576c89694d9d014254"},
  "src/lib/notifications/display.ts": {"previous": "d7ff8b3a6b6e4d38bdb91cf49dee22113284cbd9e33932ef59531490d20591ba", "current": "cef14761bc1342348d352a2562c1df3cc053a8e922ec188d5d2ac35474b6693a"},
  // Keypad navigation only renders cards. Existing signed callbacks, confirmations and ledger format remain valid.
  "src/lib/credits/requests.ts": {"previous": "a56e50516ed339c29266977b707b74354acb54bd6557e341e4af4fee73e85847", "current": "312d99a08c807e9d219b33d68a4451216c68146e6d7410d4a38842c2eb179a88"},
  "src/lib/navigation.ts": {"previous": "f187f2e11b3a59be41f7a043b4e876649ea233fa634c52694e80a4cee2294f4c", "current": "62d594b87a05a68fa0b432ea3deb417c051b5c7737feb433c13c986411101497"},
  // 3D preflight uses short-lived quote references only. Main and guard share the same handlers.
  "src/app/api/v1/3d/preflight/route.ts": {"previous": null, "current": "a6be538a73fb4557467f95615fcb853bb203fccd017ce16137813f4489417180"},
  "src/lib/model3d/preflight.ts": {"previous": null, "current": "516903954984e1ad9b3fe023e6b298cbce8e17f89ef7a7c79e92c8627e0ae28d"},
  "src/app/api/internal/model3d-runner/preflight/route.ts": {"previous": null, "current": "1b8ef856a556ebc4c6e7c3e479b2ca051cb2b37e6e3e6adf2e1e23f876bb52eb"},
  // 0.179.7: common site image services; paired guard keeps original requests and new FormLab readers.
  "src/app/api/assets/generate/route.ts": {"previous":"e862366e959f5e92a6af8be252228cc189a1e15f1f32a337c2a3adcb69b97279","current":"c508472d68e60e7e275469f3f942fe725096a850e2ed8c5890ff19a5def5b881"},
  "src/app/api/tools/ultimate-canvas/bootstrap/route.ts": {"previous":"bf4785bb0b608479dc34f7b94f45c024f5b312123f186cd077ffa0da8e34e389","current":"347b022495d4510c898674fcfb497f6c1bc9fde7d65b313733fa4a917d91a59a"},
  "src/lib/tools/formlab/site-images.ts": {"previous":null,"current":"c78db08a038f9e6fc247952d9bc354308f0b3ddfe316ad30d8276b9a807b0565"},
  "src/app/youdooart/api/[action]/route.ts": {"previous":"923132354dd1bfdef76f4a7d037fe76308051671445f81a10baa1b579b0700ea","current":"dcbcc11b7680eb1027f3f8174b764c852aed8eb4e7ad279335d4fdaf8dd9add5"},
  // Account-gated, read-only sound pilot with separate workers and no persistent writes.
  "src/lib/tools/sounds/pilot.ts": {"previous": "3dfb2eb75ca75b72ce0f247fb468cba26ab07e83b2fbcdf67c1cf07f6fdc2c61", "current": "cada179cb92145118d83789c2902166f714c2e53d1dcf86892597c360a257350"},
  "src/lib/tools/sounds/pilot-queue.ts": {"previous": "dfe4249c73fc5dcc8bea44298cb7cfefc6364ae650937810107af973374cadcb", "current": "7ae671f439440b8892f255a76f6b9413d6bbdead5d1c1dbf82e4485cf0e44f8d"},
  "src/lib/tools/sounds/weather.ts": {"previous": null, "current": "c4a331a2ee8758cbfd71ce74ce87031184d37d5587a99c6e71798b3e90de5a86"},
  "src/lib/tools/sounds/reference.ts": {"previous": null, "current": "4a78eeb8c2e8cf01cda08be9255f779f4addab749169b65d45dbb6582800289c"},
  "src/lib/tools/sounds/access.ts": {"previous": "9404f89cf730512426e678f194323e2296d1d128902c54570ea8ea98644fd2d1", "current": "3148786ee62c4396f8f50d6c1cfa595915f94b06dbaf4e5e2c3f1c6eaf1d3d64"},
  "src/app/api/v1/sounds/route.ts": {"previous": "000ff2b3809bfce25edbd8d3611a1d5a31904b8a53449b4b86422ff82e4ef086", "current": "3c3008d65260d246fff878768673ab1cde1d4350aff62d3463b23338f74c13f0"},
  "src/app/api/v1/sounds/ai/route.ts": {"previous": "c055e4d44f32fe54d71f99424deefae8d9b52c7740d81119a16a09243c06a570", "current": "a4d61578fcd51951a93291e18d0547b0e8c59e8d34c082f5f994010885a52187"},
  "src/app/api/v1/sounds/search-audio/route.ts": {"previous": null, "current": "22ff0730830883a783d8b10bd4a1a0858cb74157fc5966f7860196e6fd72f1e4"},
  "src/app/api/v1/sounds/similar/route.ts": {"previous": null, "current": "e55a624c089ffa38e927badcf14eda2e89fbcb74519b0cbfc513eb9e898e9c84"},
  "src/app/api/tools/sounds/pilot-worker/route.ts": {"previous": null, "current": "f96d1bdd89e2b962a0444f2a8b1c29b4872a0d816a052af0d81e95be30577a21"},
  // Project approvals use the existing request, outbox and ledger schema on both builds.
  "src/lib/credits/request-rules.ts": {"previous": "799469c45f97c0f002a42e54ad60b3006d5df2d911b74595f3377b699778fd33", "current": "51b76dcf516cc6b67e801065c14d14256f3e3ae4e98cb9c43f28bdeb382a0227"},
  "src/lib/credits/request-cards.ts": {"previous": "912feb3dca7017262fbf6d80c2f3783661b579dc6f1663bc32e1f22ec1b90ef0", "current": "e54db87c98a03b0acee3d75fea5c362a7559ee11e4b63d9d3e05acf561cd025c"},
  "src/lib/credits/request-delivery.ts": {"previous": "db0816d45400aa1595b363d20d851ca827c44bed107cfac14f39eaceeed28afb", "current": "1b9e0a1bf31461f33c73a0890128da79c90a84b152561d1bf0355d853a9ac794"},
  "src/app/api/me/credit-requests/route.ts": {"previous": "c51123b9d68efbb084af73da8a9caa00ba9ca1be5c9aff9a3fb662c791b53544", "current": "c1ce5a695b91ca52d46bb3d663b58039093cd6260e9c78b793aa79de39c5bd88"},
  "src/app/api/feishu/credit-actions/route.ts": {"previous": "f2affec4cbd315831d0b8d9697263c12257a974ee9bf49d9504cb85f63622929", "current": "77d64dad9d6f39df84ef73c7471b4dbc305e5b875a08a4af63864525f7e1be0b"},
  // Both builds accept old Feishu cards and confirm the stored proposal with its original nonce.
  // Zaojing KV uses new owner-scoped records and an independent task source.
  // Existing request, billing, media and schema contracts remain readable in the paired guard.
  "src/app/api/tools/zaojing-kv/cancel/route.ts": {"previous": null, "current": "0e6fb6aeda497af059b8d71ac7af08b6a53ff55042146eb579976ac041e4cc13"},
  "src/app/api/tools/zaojing-kv/jobs/route.ts": {"previous": null, "current": "7b9146c88a97951ea27e4076172b8058b5d16ebfea1c46029c1125c7ba8b1a79"},
  "src/app/api/tools/zaojing-kv/library/route.ts": {"previous": null, "current": "3a2406bf77ba1e7706fb5e6378e0f292d1e4ef19be690f00ec5e0e9c004dbef2"},
  "src/app/api/tools/zaojing-kv/media/route.ts": {"previous": null, "current": "220bff6d5a6f1e9136dd82bb407481ea4ef480adcca596ac2e3ccaa16f1e477d"},
  "src/app/api/tools/zaojing-kv/quote/route.ts": {"previous": null, "current": "b1ff342504e8897e48010b98bfbcf49a5ed24e14c2f966e71460a92cf790d681"},
  "src/app/api/tools/zaojing-kv/release/route.ts": {"previous": null, "current": "48620008daaad0321ae80c05c498c1308baa72db852c3247575316c552dfd5bd"},
  "src/app/api/tools/zaojing-kv/result/route.ts": {"previous": null, "current": "5c1d1787aefa09a8aeef9e6430abdc4665a98eb38bd12959842e09da3110e79a"},
  "src/app/api/tools/zaojing-kv/runtime/[...path]/route.ts": {"previous": null, "current": "21ff96f2ea11fee7af3296283cd118427a890a4332c13e72eb6c4aad5b95d098"},
  "src/app/api/tools/zaojing-kv/status/route.ts": {"previous": "9fdc4bd5d0c7391fb7d898bc406aa62c81df298520fe7ed5d2a1ca9980e7de27", "current": "fcd20f3f38d829f85afb70535b11f74fc326376549e387eb07b42ace9be224ab"},
  "src/lib/zaojing-kv/access.ts": {"previous": null, "current": "02b0c841597c632d490dc37dcd40dec8a5a0421758507db4cdf8ef7dfbeaeb28"},
  // Composer adds quote display fields and owner-scoped combo keys. Main and guard share both readers.
  "src/lib/zaojing-kv/generation.ts": {"previous": "1e560a3109cbf545937d85385fe6d1cc37885905f323b3e68f88909b81349eff", "current": "830d0031ab37b16e49b1499b5f4cb2829996f7ac79c13079aefbe56d568fee29"},
  "src/lib/zaojing-kv/library.ts": {"previous": "c79278674a37b3cc62e929b224d3671fdb6979e077bf20b1e85f83a389969195", "current": "8882a46b6e34597789e9c3fc98f8fbc64d55874056e525f6ec2eccc21d7178f5"},
  "src/lib/zaojing-kv/media.ts": {"previous": null, "current": "d8cc04380fba8bdfa361e1878c70ede4c53a1d89740843af5182901f78042e8c"},
  "src/lib/zaojing-kv/runtime.ts": {"previous": null, "current": "a133d3f82c86e2cf1b3cef8aa0cb440cd21e374fa80ffaa0b6343340140f64dc"},
  "src/lib/zaojing-kv/store.ts": {"previous": null, "current": "bae270e3066935a2a3a3da735a04a0882aa313d7fb90a01ec56b49143fddbbab"},
  "src/lib/zaojing-kv/task-source.ts": {"previous": null, "current": "f1429b0f30b92e37b80b3a5243ea5383bd571995827f05858c521aeb1f893575"},
  "src/lib/zaojing-kv/types.ts": {"previous": null, "current": "de01ef3b9aa0ea6630332c8ca1889ddaa32fafa0644d4ffe8ae71d5301043c2d"},
  // Sound queries and previews have no persistent write protocol.
  "src/app/api/tools/sounds/worker/route.ts": {"previous": "345bb49effb8bcd87255792db1afd69f915f0948d33e8d2af449814481ddf280", "current": "9151b61067a2e8d67e93b1d0945fb8ddd588ca377e347d6776a04fe5d939bc18"},
  "src/lib/tools/sounds/queue.ts": {"previous": "eb502b81f71eda09489819a8b3f96e2d46cf782d4ef14885ed2717c166f9963e", "current": "1150e91878cdb18f7ebc7f315f7dad11405ec8284a4be165ee01e876ab930a98"},
  "src/lib/integrations/codex.ts": {"previous": "bdc3d7f0a07ee4e59fd8392e48a103332381b12cabe195d011dfeb7be551693f", "current": "f229ea5a0fa622211d1ab1083ec3aafa3ebc227db1418124917e21089dba6807"},
  "src/lib/pricing/video.ts": {"previous": "d0a18cf3512b617b19b1847cc71f876fb814844c8b1e2f280062a5b02ffc67b2", "current": "10b32ecb79c3d1fbbfaf2c552a6b97e1778ba9207a3b5df8b3cf1634c56e1de0"},
  "src/lib/integrations/seedance-route.ts": {"previous": "e0f5270021d60ee3db9f66f1203b6c6187ec68f4641cddbd3ea12948fe16f8c6", "current": "f652b612441e9d14d97a3a262341d102c6eff5ccd6d4d3dab81b6cda50913140"},
  // 0.176.9: the authenticated 3D readiness PATCH adds a separate settings key.
  // The reservation gate reads it only for new requests; existing tasks retain the old write contract.
  "src/app/api/works/[id]/model3d-cover/route.ts": {
    "previous": null,
    "current": "9d58b549b997f6b8d47f436ca6eb3cfa835e56dcf94669a912cca23b9e40ab75"
  },
  "src/lib/model3d/thumbnail.ts": {
    "previous": null,
    "current": "e906497ba69c00881650b11240658812007db151f42a3986a71c72c71e7bd36a"
  },
  "src/lib/model3d/runner-offline-notice.ts": {
    "previous": "1a5a97e47956c4f42d1a830000dea9d1ed86167560d8f899d430361ef2a14d20",
    "current": "b04f77ac29e18382ee286305d38bfcdb0cb4d46f952af7058348cf88cd21dfd5"
  },
  "src/app/api/admin/model3d/access/route.ts": {
    "previous": null,
    "current": "07ba74e015d15f4ae59fc038e076fdd7d9b515cd683cc4a1ed41fbd2cab1a29e"
  },
  "src/lib/integrations/fluxport-image-models.ts": {
    "previous": null,
    "current": "dc116b7e7c1403ef135f9e4ea5dca62d8ae3097870742063f216d691b0986b42"
  },
  "src/lib/integrations/image-quality-routing.ts": {
    "previous": "98942638fd415d3c1f807e4759f9bdd7c029e11fc622881cce4b0eb4524fcec5",
    "current": "9325b850c919df0c566316f018ba0c86a73d519e972fa175d586e2c0911d80d0"
  },
  "src/lib/integrations/image-generation.ts": {"previous": "a864fa79bf2510e0982b83776630b33f7580e7e5895aaef41cb2dbf799bee31a", "current": "60bd7fbc763060b54ad51ea85a694cb91642f864de937f0d66ee87dbd9f21782"},
  "src/app/api/image-studio/tasks/route.ts": {
    "previous": "e4d9a75e310668878a910dbe01d5c13561dc1ed9f49f6de3ea229fbf156d619b",
    "current": "bac154c4101b51fab7902d2d750d2d6fe23dd0d5248dad9bace0c87befb43226"
  },
  "src/lib/image-studio/presets.ts": {
    "previous": "c6539b24aa1bf20b27194412cbacca1108435dde73d784dddfee12a6013d18b5",
    "current": "b11c758522b6a378249368b482d12f2c6b7f473f68417021cf08e9262adbb8b9"
  },
  "src/lib/image-studio/quick-preset-links.ts": {
    "previous": null,
    "current": "1ae94506928474689245a7c815342b1d3c7047e8207c9323d79c0b7dc3f038e5"
  },
  "src/lib/image-studio/restored-settings.server.ts": {
    "previous": null,
    "current": "d8974de2e479f1ba55a1176084fe2612e271c9578f958e31dda6c1e1fb1989cf"
  },
  "src/lib/image-studio/restored-settings.ts": {
    "previous": "7e5679227c11a4fc43f8bf997ce0519acecd0a578d773c430adc93b0347752b8",
    "current": "23c1b11f741233a86c1f4bebfa846e5b1ae8d440844e5c9346c283e332fefbb3"
  },
  "src/lib/image-studio/shared-contract.ts": {
    "previous": "9623480972bd0183713f9914144426b7218a26d2a3c4fc41d7facfb816ee3719",
    "current": "802603ec21fc8d0ada88468440ada0a26930484e4fc89bfb3ebfc2a73d25c0ca"
  },
  // 0.153.1 sessions (audit A6/A7). Tokens minted by either version verify on the other: same HMAC over the same
  // configured SESSION_SECRET, and the v2 nonce keeps the 32-character shape the old reader checks. Only password
  // sessions without a v2 nonce are refused by the new reader, which is the planned one-time re-login.
  "src/lib/security/session-secret.ts": {
    "previous": null,
    "current": "518047d48b2ed57e50d5a28416529a0f6ca0ac3955b03322d4c40b377e84895e"
  },
  "src/lib/auth/session.ts": {
    "previous": "1bc5400595e5a96100c361b1e8f3bd432613caac025500def48cc814caca0602",
    "current": "930cae4895811ef5c1e3f3a55f423a84a94dc9a3b297e019740f54e8b9443e0c"
  },
  "src/lib/auth/session-cookie.ts": {
    "previous": "e271516e438db68bc2c1dcfd74434bbb805a69384e36b5dcbcd30c432fd78335",
    "current": "24fd76621737f3fb62c1dd58ebca638f7a4aa403988eb61cdbbeeb829af9d8d9"
  },
  "src/app/api/auth/logout/route.ts": {
    "previous": "9e2c2463c292759b9aaac69a4261367ab9b626a0c9c67a5f3461993bb0028458",
    "current": "bf96a6c13ae5810a8fd1fd18d14ed0435cbf5ba16ea407fee1718fa265b576cb"
  },
  "src/app/api/auth/register/request-code/route.ts": {
    "previous": "c24b30ce3d46af8f71671feffde2d08bb0b8eec8803ad9ec0ca4ee95f02c0581",
    "current": "aafbe7ab044cda03a36843056468dd7bbea74434279c94cc18e4553f47d82b6f"
  },
  "src/app/api/auth/register/verify/route.ts": {
    "previous": "2a51adc8b3a3d7bc9dbf5db8a49a4aeabc1b50eb4aea421b2a80a0caf8d47725",
    "current": "44cc75d68b85c6e0077655be3706a10f6c404c7e59b5e141cc2e8487bed24020"
  },
  // 0.153.1 signed helper tokens move to the shared secret accessor. With SESSION_SECRET (and any dedicated secret)
  // set, the key bytes are identical to the previous release, so tokens issued by either version verify on both.
  "src/lib/assets/direct-upload.ts": {
    "previous": "ed1a53b945514ecf10c91e63f2f043471833aad66572de62abf0c679ce0a36fe",
    "current": "3cdf5a1a4485922f3b5facf7f3cbb685f69b56ebdb2de7f521c9c1eb76b3373f"
  },
  "src/lib/auth/feishu.ts": {
    "previous": "f9db5f221f87922208f3f5519c73d28ad7ef54afe0786e69730708649eeb37f5",
    "current": "b89d32c81a9c9f4a3fcc432f3cd554b25f8cfab106e76d41cf79b9c2296e06c1"
  },
  "src/lib/auth/registration/challenge.ts": {
    "previous": "8dcd12b9c7a0fdfa1494249c2d2e270550b9ccba78bbce718eab7c1ed3a8ee17",
    "current": "690b987601027c81a4bdc057da0bcc5c717cdb4bbbb58eb8cc9871ab9070ca4a"
  },
  "src/lib/bridge/panel-token.ts": {
    "previous": "2f1ecefed6c1bea5b30b269e32cbfb36319eb5b8000e167b87451154c8a29842",
    "current": "3b9d35445258aa6ceb8a40de9845d89f99978db35412f957b299bbd407e363ca"
  },
  "src/lib/works/context.ts": {
    "previous": "3dcac20a07454e003e275c5eaf2163ed1869b1a95eed1da7ef7212a31676e935",
    "current": "8dbaf693718a689c77f452ed363ed578e55310a72451cac81f4f37ce177aa71e"
  },
  "src/lib/works/filters.ts": {
    "previous": "9c9a53931179a98575eff41b13b308c61c37bafaf88817f3f2100b79c2c5e064",
    "current": "ee1b9b50c092b5cb0a78fa9a76933920883d3090acc223b30226c1560e359cda"
  },
  // 0.153.1 video delivery callbacks (audit A3). New tasks carry a per-task token; the new route still accepts the
  // registered shared token of tasks already in flight. A new task's callback that reaches an old process is refused
  // and the pending-video finalizer completes it, so no task is lost during the handoff.
  "src/lib/video/delivery-policy.ts": {
    "previous": "9a1445de8c469711e1f81ff231c6b9c9568291ae9a9c73163b016616cbbccb3c",
    "current": "d3e58cc1c4ff3c46877f0f1f6499d0df93ae72b5fa47cb40b8a8d77afedee32f"
  },
  "src/app/api/provider/seedance/callback/route.ts": {
    "previous": "ed8dd73c4e00ab1b0199304b103f9f1705281db7fc4c0ab6f80f896b0e3a512b",
    "current": "3ddcfff28e75e80c0b0c9ee8c3e0db33f038bdc18d968855e7132e111c1d9274"
  },
  // 0.153.1 status and settlement in one guarded transaction (audit A4) and 403 for refused access (A12). Settlement
  // still reads the frozen amount inside its own transaction, so an old and a new finalizer racing on one task cannot
  // charge twice; status responses only drop callback data.
  "src/lib/video/task-finalizer.ts": {"previous": "a7928323b92c521b8e9286876d131a54860c7b2960196967da90420a17e3ad7f", "current": "5831d0a583f4afd84995776a758cdfcfac2c092be28069ad767653a9d93c2470"},
  "scripts/finalize-pending-videos.ts": {
    "previous": "d83e096c40273eea87a670c2bdd82729311775550df5f77cb37b2c00d61e3e83",
    "current": "bbeffcacf1e686931f6683dd022c6a3d41e0d05b7b330e021a75bf56724f66d4"
  },
  "src/app/api/video/status/[id]/route.ts": {
    "previous": "ee530d9772c654bf48417df7871a0d2e21172e225febbd75cf264d0e59f3b80f",
    "current": "83c11bf0df06d449dbbbd91c8d0291f0c2e3f54b9729a2d31b1a69f398cde6fd"
  },
  "src/app/api/video/retry/[id]/route.ts": {"previous": "cfc86e27db93ca8512037c1595d5ab6bfd2e77968dba6d3fcd9b7a65c850b9ef", "current": "768b69d5f57d7d49ce3867a4616e16ac3a1feb6a75b1c6449828e870b77a831c"},
  // SD2 Seedance continuation uses the existing intent, quote, task and retry records.
  // The paired recovery build retains execution readers and keeps new continuation admission closed.
  "src/app/api/config/route.ts": {"previous": "2de7d6be2df055ddcb3ab27a65ecc3f9b4b4899d9d6534b5e706ef2c94da4889", "current": "f34fa4092038c4d0e0d094f8ffe4712f25478dcdc87b5bd16be9109dc30dc321"},
  "src/lib/creation/intents.ts": {"previous": "3eeaad5dd6023a595c326e05a976c8096ce672df1d5b4e66ca23d5ffce564f14", "current": "a3baa679d5999dadeee1e0d161a57aa5e4ea8dbc7334f9643c681e95a57c1cbf"},
  "src/lib/navigation/task-reuse-client.ts": {
    "previous": "c6b913e7538547939bba8164fdd8fb2a6c10b121c21e4f6e6cb613312b2c1157",
    "current": "e03ba98b3471130b9fc92fbb3fdba9d11a28f46b4355ba2f1d51800a449dc1c3"
  },
  "src/lib/pricing/video-context.ts": {"previous": "1680b81aafcd3b4b360308fad8fdcd9ee9abef34b6a1e14f678df42991d5dff3", "current": "eb1359713cad2f9de16c54775b331564b5db11dff2ffb0e1d31159f694f3d738"},
  "src/lib/provider/error-message.ts": {
    "previous": "69cbcb58d4b906ec45c2aa211908680a29f66d37ea0c7d23d3c5dde5436db97a",
    "current": "bfbfda846ba15917af1d955b2e124d8ef32dce165c9813caad280c62faa71af5"
  },
  "src/lib/provider/seedance-video-extension.ts": {
    "previous": null,
    "current": "49c9bfb7bd867e0454fab2e5a9b756ec303a7dd2dd145adbc17c42bbfe1b6aa0"
  },
  // Invited members use the original revision and history tables. Older writers preserve access_scope,
  // keep enforcing the same revision, and deny shared access on rollback.
  "src/lib/canvas-documents.ts": {
    "previous": "7d6f3a63850cdc30b2dbae2fb6fb9540b023f48ee3ddac50da3b045fdd4fceb3",
    "current": "81ec7657a67a8a62e0ee796683a91797d12a073a16cc0d1d47c9dc4a1052e51b"
  },
  "src/lib/canvas-collaboration.ts": {
    "previous": null,
    "current": "82e6bb1beb6742cd7fbd8573d19275774a83918628dd0ecb72d63217354d45b8"
  },
  "src/app/api/tools/ultimate-canvas/document/collaboration/route.ts": {
    "previous": null,
    "current": "9088216fecd53ae27af85bb7b585bc1a0c8af2b75e9252c738f68e68e939ed4b"
  },
  "src/lib/reference-albums/permissions.ts": {
    "previous": "404a0325cc9eea6e9d2abf3b944ae754f3116cc8cd7effd0c70fa4a04b62e31c",
    "current": "48738e5c245c7cf77964e00da7a3fe6e98d167fae6023d7b63ad1a9e1f914598"
  },
  // Add the failing step name to quote errors. Flow runs and quote proof stay compatible.
  "src/lib/tools/toolflow-runtime.ts": {"previous": "b056db2f20b215e13442527679bf11f9a6fe0bf69f972aa6f9c311d4a89057f4", "current": "3467e5ba95b116b50108896e36721e9e11a46ab79239478e4a804408ceafce62"},
  // The review service uses separate, account-owned storage keys.
  "src/app/api/bridge/gpt-reviews/route.ts": {
    "previous": null,
    "current": "698cd0ea346eb8772046d83a72279d05ccdf729adc23a9aca618ee806c43d367"
  },
  "src/app/api/bridge/review-connect/[action]/route.ts": {
    "previous": "03c8ed4f0b92738788f3139588f7247bc0b6badcae622dedd41ce6c23c55f728",
    "current": "db2d103955e42a704e31ee3ea67b2f75d93af7c4dfd78b2eb7d37cfaf09fd0e7"
  },
  "src/app/api/bridge/review-mcp/route.ts": {
    "previous": null,
    "current": "86de78b56b09153e661ef583616c8a348540448c9904e2ce04999ae476419796"
  },
  "src/lib/bridge/gpt-review.ts": {
    "previous": "fd631a00a3d7e72d7cc76884a3f9c470b92672778fdaa54c7c8db75a941d5778",
    "current": "8b929fe6e564dd32a10b61ae16f687e3e0bc9ddf8b4ea03af778e7c7762579f2"
  },
  "src/lib/bridge/review-oauth.ts": {
    "previous": null,
    "current": "1f6411c340a089e6802f6614f73458feeaa8455557c02e6861ffddf6047be9b6"
  },
  "src/lib/bridge/review-pairing.ts": {
    "previous": null,
    "current": "33d9560bfaa7231081e7157274ac542c607a820c472e890da2e0bf7c82f5de67"
  },
  "src/lib/bridge/review-request.ts": {
    "previous": null,
    "current": "74c887a13b4ea4be07d49a2950adaf2b9dc7831a7ec7f7db9c2ebc857b05af51"
  },
  "src/lib/bridge/review-tool-image.ts": {
    "previous": null,
    "current": "d97523bd3fcad6809fa086762b9570099cb9379eb813f188ebe2ee054fc8730b"
  },
  "src/app/api/bridge/gpt-covers/route.ts": {
    "previous": null,
    "current": "9a0b684445d004ef5b80e4844085f2dc5644d4e98868770ab3c249473dd837d5"
  },
  "src/lib/bridge/gpt-covers.ts": {
    "previous": null,
    "current": "8ca21c80f27dc4015eaeeb3691c244d22949557569ed1322543b34ba86ec2a83"
  },
  // New account-private UserPreference namespace; no schema or existing writer protocol changes.
  "src/app/api/bridge/gpt-directory/route.ts": {
    "previous": null,
    "current": "1c5623be0f898e10320644b8608f41783b6c2c898cdc6371a045871d077534d5"
  },
  "src/lib/bridge/gpt-directory.ts": {
    "previous": "497e86488f2ee7410316eeb5526fac69c2b3241ad72671bc4de3c97da69460c7",
    "current": "c4775bb23c457c6a175f10c34ce9ba6c47bc82638fbec8826ff3e959cfb1ed73"
  },
  // Owner-only lookup for an existing work; sharing writes keep their existing endpoints and contracts.
  "src/app/api/assets/library/share/route.ts": {
    "previous": "86bdf34ed1786dfc601147ba39e132ca6e11226e07539110fc101671b4245e16",
    "current": "619de8ffeaa844b152f17b462ef81c2e3981ee5e4059c6f43a701ad3d7d85cda"
  },
  // Read-only account-filtered logical storage accounting.
  "src/app/api/bridge/storage-usage/route.ts": {
    "previous": "cf473257c8bbe4073029460651c3521215c2ce456d926007d832144e237e3e93",
    "current": "84efcde3ad6a51e7a5ee7ca75ca73ebd44083c640b5ed9215190657d4953bcf7"
  },
  "src/lib/bridge/storage-usage.ts": {
    "previous": "c628e1dd7abd604fadf10a513a2c883cfefd975985b4d32da71cb70a2626d105",
    "current": "b456b4edb2ed7a5e03a66397fa706ea39de21d4664aa105a4112b3cd2033e0c2"
  },
  "src/app/api/image-studio/gallery/tags/route.ts": {
    "previous": null,
    "current": "60f59018aaca691de912bebdbabf32e3976d13da0f21805b83acd53c343f8783"
  },
  "src/lib/image-studio/gallery-directory-sql.ts": {
    "previous": "47676a3448514c0377ecb3e9a17472d628d9db81fd7ccfda337d4e49de5f1c91",
    "current": "6ef313766574bf6485619b22059af22706256c116088003254878cef86290156"
  },
  "src/lib/image-studio/gallery-page.ts": {
    "previous": "67a4035f0ec54ec17ee4188ff4fafcb0b6cd22f3f8b174116eb71f9213c1406f",
    "current": "ed5b88462ee00e5d40f398edcda887d89633458e0f6ce91b6649d12185930bbc"
  },
  "src/lib/image-studio/gallery-types.ts": {
    "previous": "af1667f889020aa6cc079aa89c570f3f66b468c0758f36674143461e8db53f32",
    "current": "a62ba506d8639b6dddb9fc2bc48d108dc3cdc23fb41c81882c57cbdb83128faf"
  },
  "src/lib/image-studio/gallery.ts": {
    "previous": "38bfa3dd7d80e1b9b3eb31ea36a4ab1fce9feaf32702f8b74298213b5744cfc3",
    "current": "7ced61d1cd29e128f86be55393b2df56933bef64ac10cb435686ae4cd211b0c0"
  },
  "src/lib/image-studio/template-tags.server.ts": {
    "previous": null,
    "current": "ee708cdb523303f214da30f4602a7b11899df7de06ac5673cfdecce393928501"
  },
  "src/lib/image-studio/template-tags.ts": {
    "previous": null,
    "current": "095add029e78ef64c0a61e383cf855515e85cf8c7a648b7e8828d6252375415f"
  },
  "src/lib/image-studio/synchronous-admission.ts": {
    "previous": "67a1c53406516b0b90c7159d3447db9a80bd2aca16cac2efcb32ce59611a4012",
    "current": "294bc37f200b8a6fbc08df63b62ddfd28fec2b6a343ab401e7a14bdabbd9c2c3"
  },
  "src/lib/image-studio/process-provenance.ts": {
    "previous": null,
    "current": "7c2371f1ea8ab685d409a1ba72ce8ce3796a2e6075d244760296dff01c45ad5b"
  },
  "src/lib/pricing/runtime.ts": {
    "previous": "1ebf813f1bb6065dc4153e0482c7348ba4b41bd63cfbfbaa1efa44d5ca747f2b",
    "current": "c795b8f6c3370cf1402d78989a6f1d66757f9f1c2a9c7887f4e210dd3fe2317a"
  },
  "src/lib/image-studio/tasks.ts": {"previous":"fba661a9696f1997ea6e4cedc64af63959350372867a27dd7e014d87759cf2bd","current":"003272dbe023d54c249cab262fb3c1795bf94ff0cb76b5500483dad4561eba50"},
  "src/lib/security/private-prompts.server.ts": {
    "previous": "c86f5f0701c819612402ead0f23ada2255cf308dfdd6df70e736383b9ab64db2",
    "current": "ff29e9bc73536293bfb079d8def40bce5453859bf7313524f75b53e34dcc729a"
  },
  "src/app/api/tasks/[id]/reuse/route.ts": {
    "previous": "3235ddd39438362e0cfeb71e3b0323493dd508ea8a13a437b2518f12f2ca7bbb",
    "current": "0e21bc786eb89e696348fcd4caa375a759972adf4561a4d7183ee2ca3fcb59b9"
  },
  "src/lib/navigation/return-to.ts": {
    "previous": "43c505a2f43194f0c6623ab27f3fe82d78a92f3129957e95654e7b75ce49f5a2",
    "current": "f3bb58c1211ca4faa3b4d849613488d40f056febd66a552d82904e6f90b63786"
  },
  "src/lib/navigation/task-reuse-operation.server.ts": {
    "previous": "f21dd26c366fc23de806f16a0480e454749d016273f0320e6fb63baa38e0efa4",
    "current": "74dbb5d6b6c7ffd7e450ca3a8ffd96680a96e489ab863bc1921321df27614796"
  },
  "src/lib/works/provenance.ts": {
    "previous": "b9fa75695cd62200748dbc1751ef68f067b688cc65ed9f6c2014cb251044de7e",
    "current": "5b6b57c2f41e5e05146cfde2ce6e11edd448e8930113c3921856b75a30f4b351"
  },
  "src/lib/template-studio/worker.ts": {
    "previous": "979db85e3fd75e6833ca0be1962ebff81063ef1fc0a1948b2bb194c646839681",
    "current": "e8405e4f42033710450f6f4d6c6d4dcaa031059c54ec2b80bf1d27feae01b1a6"
  },
  "src/lib/template-studio/assets.ts": {
    "previous": "7adf93646006c92e776f3811ed1c4abc1c5d04cd1e51593fa44a379e3ae7d7e3",
    "current": "318969b2ab61a4038b49d7a0706d1a9b741069b4b3d08961117ca5f5f04a71ed"
  },
  "src/lib/template-studio/private-migration.server.ts": {
    "previous": "6609babd44bef102b18ab757383400a263098defcad8b9f790ef8186004252ea",
    "current": "f600f9026a3ecc158930dc2f0b4e8ba47ea711054a11416c008f0061351349b2"
  },
  "src/lib/video/multiview-action-contract.ts": {
    "previous": "55f081440894bf13d7347e5d55db29c7359a57f1e4f0edac4b7de86f408dc0ec",
    "current": "e33d532c04e447b709e76699d30c40f7154083bc5db4458bebe3f8e9cb4456bb"
  },
  "src/lib/video/multiview-action.server.ts": {
    "previous": "908ba7f4eea708a4aa49060cebc3b9d928317d61fbf6a70f67fe591e64b9aaf1",
    "current": "0376b323e599af1164fabfb061ed481bb774a7af2ac8e054a4b73b5cb511abf0"
  },
  "src/app/api/video/multiview/actions/reference-runs/route.ts": {
    "previous": null,
    "current": "ced158868a0076a1830747077e6b7d193a7ee8d0531ba94fa7411580cc04bf5d"
  },
  "src/lib/template-studio/types.ts": {
    "previous": "4069178b69d76090e5c6b979f05eeb39356a252f907323cdded757e9897136ba",
    "current": "22ec0832222b27821bbdb25a893ca1884f6a713af973cc3e023b3fcadc588f98"
  },
  "src/lib/video/multiview-action-restore-contract.ts": {
    "previous": null,
    "current": "18fdaea4167c9e21298179c53efa3e15d06d08a5ccf427bf9052f2554715a5ff"
  },
  "src/lib/video/multiview-action-restore.server.ts": {
    "previous": null,
    "current": "e8b535b98a96b41a8b4f8c0c05fc677b73fcaae4381b4aeaea436bad41f154e5"
  },
  "src/app/api/video/multiview/actions/restore/route.ts": {
    "previous": null,
    "current": "187a814ce5fd31995029018f54f6afe0e12b8e248c12c56c7cc361c7246aa957"
  },
  "src/app/api/content-reactions/media/route.ts": {
    "previous": "5a957d5240a043edac99b2cf192a428d5f29d281173cf897af50b4c96400807b",
    "current": "83210404d4f668153293a22441664024e85b9265afc354121065392cbd6763de"
  },
  "src/app/api/ip/tasks/create/route.ts": {
    "previous": "b64816a163f97e5ae74fa8b43edf10f95d81cf5a1dfbea0de5000bb3f9132460",
    "current": "77b53bbf7995c7572d3cc975c5804965d374d70e7e544c0edc580c84c03d518b"
  },
  "src/app/api/provider/reference-media/route.ts": {
    "previous": "eb4c8da84d9167cf2cffcec793708c77ee29ae66380e34bc8b73a4a148ff8058",
    "current": "46f77fd06f7d93c3d656ba192774efa9ca5164866600d158cb7f7891111d2074"
  },
  "src/app/api/reference-images/[id]/content/route.ts": {
    "previous": "e5a50db569c503a834bdea0bd96baa49ef4d5dfdac0a9c921fc68f2785f11d36",
    "current": "e072ea796049e6827368632211e6a215b1edb4f4fb1e3a071df357cb399c0569"
  },
  "src/app/api/tasks/create/route.ts": {"previous": "a95aad443ba595f260037db8828330353f881926212fa4c87fa914c9876d93bd", "current": "84ef965240e7ec34fd739f1a3b401a1a39f674096504a55e758beaf16b564d4f"},
  "src/app/api/tasks/request-status/route.ts": {
    "previous": "055872c1708de76b67549bb394da5e4426d406d43d642323b2e422bd14c713a5",
    "current": "c0bcfa231176dce4206c998ec7956a04bfb46b3e295631fdc428320b8c19ea3d"
  },
  "src/lib/content-reactions/content.ts": {
    "previous": "e0d271e2b6c2c97ace737fa391e880c767aac07b437e7b509bdde6b6a1b13144",
    "current": "77441a0e6aedf80d2ee50acc76799c292d77c276b87359bccc0b6713dc696d11"
  },
  "src/lib/generation-retry/store.ts": {
    "previous": "2141b2b4521cc77fdee2da74721dc53659a9f22779e03f496f8e19cc71ed16de",
    "current": "207b31d3644745b6fe3061d4fe8d4bc2ae3dc71e8495269db441343236af1969"
  },
  "src/lib/generation-retry/video.ts": {"previous": "37a4825648972669edf173abe4515e92b9d72d6387bd9365e29620810e5ee9db", "current": "919b77c738a292cfb306b637d98d5a3213fa2ceb2183c4570379d0895bf10af3"},
  "src/lib/hooks/useWorkspace.ts": {
    "previous": "ac13b950e540950d573833e38ea6692db1299805e126102c718b0cf8782fd93c",
    "current": "7e2d8a0446c40672034ecfb13cc0f6a1cb4340e472e74b90544fc7c3d6d09153"
  },
  "src/lib/image-studio/media.ts": {
    "previous": "d4f28e34e08c98d120a1fcaea7466454eab252cc5c4ec03d719c41939fe9e348",
    "current": "83a8ce910f302275e75d885b7b8e3810dae788f6306f8ff2c962596aac108a4d"
  },
  "src/lib/image-studio/provider-error-diagnostics.ts": {"previous": "7b6289ba9c2b3c4766c90d42c18d5221284ea1bcd1daf949657b32a403262cef", "current": "5364d84548a7e0cebab8b39c6e9b9333c6b5a837c1d4c2d8292f9a98bbe8f9c7"},
  "src/lib/image-studio/worker.ts": {"previous": "ad310263d38a580c70b9d1a05c0d02cc4d6e8886094e7e7f2ef966cccb339840", "current": "e6e9c1681578754e5fd43cf169bdec6cca49a761e68746927cf7efb79a735d25"},
  "src/lib/media/authorized-image-response.ts": {
    "previous": "3cf24e0755b54a5f9945af1808c258ff50c20d2903da4e24ad2635641b805cec",
    "current": "9adcac9aa83642d4081620d62a6e9632ff27c0e4f8976a16cc7436fa4787aa63"
  },
  "src/lib/provider/create-diagnostic.ts": {
    "previous": "40faed5e9cddd36c5cb290a3b537f2b74146f27515fd0bfc0b80d0d5cc0f4a38",
    "current": "227fb5fb18a0ce308423b849e1229efc85b54a15146ea6bba2914685da0667ac"
  },
  "src/lib/provider/ip-reference-media-metadata.ts": {
    "previous": "fdfa077871b4d03ad1b24095f69d41761b7e0bfd8a68c344d79563612bad9e27",
    "current": "d9b8b016eff5dd5ace932db2548fa062366ae54e9cd97656f39e39bfd0e4fa51"
  },
  "src/lib/provider/jimeng.ts": {
    "previous": "f210734c872b4dbea4ac5b3c1157bc4a54519c51a3ce97d36640294cd0fa3472",
    "current": "7e926b5ac53fbd628a9032dc80d07944fc343528d36f59ea6cf3f9d914e97d81"
  },
  "src/lib/provider/reference-media-redaction.ts": {
    "previous": "284040507f25703a4138c9959c2d6370e4162c9f7a4852b6c91bf1218135d188",
    "current": "02c0be2bae8e38782860182884c10d7a509259bf888e22a5709687eabf31688b"
  },
  "src/lib/provider/reference-video-delivery-build-mode.ts": {
    "previous": null,
    "current": "ffdc9ad2cf4a54240cb1dd78c3fe4fbb67c37c8e3bb0355ce1c5b88b1a8c0dfe"
  },
  "src/lib/provider/reference-video-delivery.server.ts": {
    "previous": "b273f8a9b682f3c8bf10cc26486ec415cc021bf86660e9956c9aed51031c8196",
    "current": "e7d875afed4d249674ccaa38cd3d49b30258dadfb4557b21f35f578ce328f359"
  },
  "src/lib/provider/volcengine-ip.ts": {"previous": "3226291af99bd11666c9bea44fd6d90bff1b7a0a34e41377c2c6731f25ebfc86", "current": "ac114af68f4f3194a347750e3eabc5aa0c63d0901f1378017ba63f854bd34e90"},
  "src/app/api/assets/picker/route.ts": {
    "previous": "cb3e3e7f143f2bf575d8ee6413ccb4cd558457ee207d8994e05d40d9b886fd6d",
    "current": "bf0fa76dd1c563c2260d57b765dace41db730b5383af5df04d2db616f792ba90"
  },
  "src/lib/assets/picker-directory.ts": {
    "previous": "2d97039774165f86a450a9138aafe05345477c9c098f26d9db343a070201b845",
    "current": "f2d2ae7bf186120804848236372a652d46e5b06c10fb122b7147a31b347fecba"
  },
  "src/lib/assets/picker-types.ts": {
    "previous": "ba4e4797e012f570b56b75d2bdf384750a6fa66bf13f7d4912109ffeb7844cdf",
    "current": "aee00719a642f6069cd3ba59b365b20946618e0df3380ec479de01d8b5853e89"
  },
  // Member video API. The paired guard reads the same private results and staged additive schema.
  "prisma/migrations/20261127200000_customer_api/migration.sql": {
    "previous": null,
    "current": "32eb4984669242769d528d47ad148dde0a71d214b8cbd07d8384bc8d4562d264"
  },
  "prisma/schema.prisma": {
    "previous": "1a6106c960b86a8a73847c8c939f5e894e1d4f85136f28a626f57df10b3d71e1",
    "current": "a8aff31fff4d882970141437ce6a35381db2ae6ad95753ca9aaa8cf00eac552c"
  },
  "src/app/api/admin/api-clients/route.ts": {
    "previous": null,
    "current": "27608455b5686d1a253f36e6d18eced9f6cde54f4b827fd765907f954c362889"
  },
  "src/app/api/approvals/[id]/route.ts": {
    "previous": "0e6cedbe87631df9ac34f82dea0109b9f93313068dc5095351550274b7ac5cea",
    "current": "9f4cabdd0ebb983484f93296b80f74ac274302bc5a72cd725ef84ff78f2d922d"
  },
  "src/app/api/approvals/route.ts": {
    "previous": "46be634213531cd4c83c73c2115c653d5b7423046698215394a2f2236d779af2",
    "current": "0a67f9c31f63ee74f71256cc8ef5a317d503eaf7a7b1dd28e21edcf7db074ea0"
  },
  "src/app/api/assets/library/bulk-move/route.ts": {
    "previous": "a3be40b0477dcbcb0d621d788f64b0ca500ee0ccdf11978645cfc103f8ce2e28",
    "current": "1a0313f506ce1dd7e5782049aa5ee20d67f0cde85e1760e5a382d48f90a85400"
  },
  "src/app/api/internal/customer-media/[id]/route.ts": {
    "previous": null,
    "current": "0cafdfc0d9ec1909ccf39a3236e54ce519ec0628553859ba5d35e9e3bac12c6b"
  },
  "src/app/api/internal/customer-video/[id]/route.ts": {
    "previous": null,
    "current": "ffcaa5ab2ab1cb57cf67a65f53220c3cbcf16c32012747a1199e25b29e33cfc6"
  },
  "src/app/api/me/api-access/route.ts": {
    "previous": "b93fa9300fd5bf2dd6c31331648f7700496ea8556de67fd5f35f515edba872c7",
    "current": "e689cba7d2c6042ec1cfaa740116b8f750528373e6f0aae89d9d1daa78bd089d"
  },
  "src/app/api/v1/[...path]/route.ts": {
    "previous": "94fe013f3713e80d3e90b315e1b9bc47ba7ae7dad7073c4f223c923406ba0194",
    "current": "fea4184f041b9b81cd28f52c9976d80eeb12842925b76051ca2adf8b42b8a89b"
  },
  "src/app/api/video/play/[id]/route.ts": {
    "previous": "99e23216c99d4ca078f6d935963acadbcbd551596295f28fd170c3cd81468e0f",
    "current": "58e6093258825a4174fb27c57f4eecc5febeb65b41aeecbf9f1ff4714a513efe"
  },
  "src/app/api/video/thumbnail/[id]/route.ts": {"previous": "8a7e5cf3920868b4d772909e681df67d048abc00e0972dd258f1dc05abc64ba3", "current": "1aca553f400aeedb43347074e05c513c55274410cec89714662ef9b749ea2f69"},
  "src/lib/approvals.ts": {
    "previous": "3ce420ba5ca830ac191b1e8d67b22a5e4b94c11963108e2a4576fcebb846749f",
    "current": "00e40cd14e0f0293b3d861aff18de6c4836119eb0772f0c5cb8ae31672d31e30"
  },
  "src/lib/assets/library-directory.ts": {
    "previous": "5e2f809b840416481cb96cc36578ee53643ce1107db6e0e44d1477b48c45c9f8",
    "current": "8eaaff3172ce92df8b87f4eed7878ecce10c608e6ba233c45a2d5bf14b05ccc3"
  },
  "src/lib/assets/raw-upload-state.ts": {
    "previous": "2f705fc2e536bf910ff24dd2c5c76e4023f234f207e6a929e310594e13a19e25",
    "current": "33a9494e6886481b515a9737556cb3942880ed5de16eab4fcc329282df39048e"
  },
  "src/lib/assets/verified-upload.ts": {
    "previous": "d666f0af356d155821e15b9e4b8889908c27d1cf17a4a8e8a93ddfed3f4d893a",
    "current": "5b0a5bfc68ca43786f5e208e84a247cd93ad3855441928b9a27dcdd2fab17bf1"
  },
  "src/lib/credits/policy.ts": {
    "previous": "535efce33a82954984ea92ea66cfa463091ab6fd354c45728a37755e5474dd0f",
    "current": "a743b347a2275a8a10770a9e2f8277b397b14408638784999afdbb9ac379220d"
  },
  "src/lib/customer-api/admin.ts": {"previous": "1d5454b7dc867068c541cec6db379f6fb33d172ed9feeb311f8e1b5599b19834", "current": "24b7115fd40e3267a12a575bf2c4d2007bab3ce32852a3cb54efb2baa3d6aa0f"},
  "src/lib/customer-api/admission.ts": {"previous": "3d088e1c2c47661ba567cf925b8d3a2237af23842fcc022886df712827901e8c", "current": "27888f3e93018812672e4ba29a074ce35e1a5c7e1fd8ad50f9202e9326488201"},
  "src/lib/customer-api/auth.ts": {"previous": "6fa6fd0b240c9103f8ae4818d02c017330131b6a42b0d176f8cf61f2095c3e69", "current": "4987b5a1d75fc8a43129c12841dc53370b2e9cef8fbd397179c8b00d9934eb65"},
  "src/lib/customer-api/contracts.ts": {"previous": "b6c5991fadc0c898e3739d493cc8956809a5f3246b300e1c41c6fdeed284d158", "current": "ed93eb4f501f5ffa8abfe7d03d5ee8105528f31859f341c3a347bdc511908c24"},
  "src/lib/customer-api/file-response.ts": {
    "previous": null,
    "current": "f34fcd3c185758d949959d49dc795f56c514d23704d25008d8b88dff721c1f35"
  },
  "src/lib/customer-api/input-assets.ts": {"previous": "81c86be10db8e263dd19741eacca7961872fa13a0646a41a8a4ad386ea3e53d2", "current": "7680d930e241edb35ff866496ce6d6c3fc5903cadc35730eb7f03a892ffe994c"},
  "src/lib/customer-api/members.ts": {"previous": "8c00f5dc3ed257e365198fa2f24e6821a81369dc3955656802bce3799182d2e5", "current": "e7f138f0416cc80f97ef034cde8f069d6566444ad7b22d9dcbc732f5be33e1ed"},
  "src/lib/customer-api/output.ts": {
    "previous": "6094e7fac378ef0d019f56035e0dbf9fae82f0269b3b3c4e9337d37797ba9eef",
    "current": "f8da23c09bc86e0663e26a3b491cf56e351164fb6274d730b0e77cb6247cd03a"
  },
  "src/lib/customer-api/private-media.ts": {
    "previous": null,
    "current": "735d726541e7655d4b69de235f2600f6011d453cd8c99c7deb66fd3722540330"
  },
  "src/lib/customer-api/recovery.ts": {
    "previous": "2f3f266198339cdd3e786af3ed2fecbf18a7474af6b674a24ed63a48db528005",
    "current": "08300c1f509241cf2447d71f77a24ea32b70a24511904c5d93b96c6824eeb164"
  },
  "src/lib/customer-api/api-links.ts": {"previous": "207ad6dad6f7c0f7c3aa8933275d111497610820a52eec6f40f2a47c470d3a3c", "current": "37fa9d25a50767fd32e71eda6785c1e161ee59edc5cad507bc738c8e256f2285"},
  "src/lib/customer-api/enhance-create.server.ts": {
    "previous": null,
    "current": "bd32440a6fe24906ebc701677083b34a697b0584bd6c2d164abae29e5ffd0360"
  },
  "src/lib/customer-api/enhance.ts": {
    "previous": null,
    "current": "317b2c9bb0d430b1f74e13f4e6ed444311b31015fa21db935bfede8cd39679ab"
  },
  "src/lib/customer-api/tasks.ts": {
    "previous": "67f1bf08e11341a09fb6966c7f56508c72a0b92626d4b5ca5bb3eec638b8f70d",
    "current": "2c55349e2be721272cae2f852e851a75891b641ab1b7121d679aa95d2c687a06"
  },
  "src/lib/customer-api/uploads.ts": {
    "previous": "407c44838964e62a352c2de0be0a1e4016be7f3f9fb076ccd38f7f17325accd6",
    "current": "e453906c562117b175f5b950c68a82391e73bd554db5fb331a2a35d540262ba0"
  },
  "src/lib/customer-api/usage.ts": {
    "previous": "cc9b18ecf5bf0bc6473200465b7dfa3ffce5140fa8eaa183fb285ad9cd9eeace",
    "current": "ff99d71d6fcd03c9f166fa1dd3a628c354e6d18c183e5c26cb7998e8b700ece3"
  },
  "src/lib/projects/permissions.ts": {
    "previous": "5d5fada44fa95eba9b93865ff4206387e680a2c31adb1edae0019bcf813a1470",
    "current": "9fcc684c4381b8f28b826562c500d02612bae0cf432488c7b07c4adee6058733"
  },
  "src/lib/provider/video-task-status.ts": {"previous": "20a2caee2b7db6ec1ccef3e8b7162219eee06211de4f325a83c00acbc1726d4a", "current": "0cd2b361de5f19634db5e1d34fa18569ccaa49be30a831dbfc5464866f2106ca"},
  "src/lib/tasks/paid-generation-guard.ts": {
    "previous": "26983d545134f71ae82f5ded7ba8e3eb9c06cedd903ee47ac0a3864f43e6b2f0",
    "current": "d704ee9e0efb8cbd2e2d73327caadc7a2c5d7bb16dc0d682a5b61e2023dd8ff7"
  },
  "src/lib/video/delivery-status.ts": {
    "previous": "a0e89082d670c4a01910fad654655bc4f1e3fe2a7820aa8b10ac01046deae785",
    "current": "3e17d454d8f1dfc8b6d097a3ea80e7f9383a770019d13118076374b6629a2200"
  },
  "src/lib/video/finalize-pending-candidates.ts": {
    "previous": "ae0facabc5c2d6ea8a6207d5d07b35247f91c58b14a7786e3cf026942c3aede8",
    "current": "2ec94015ea92bd365d12d6f93c8f62d328f5b096444b25009799b7af57f76523"
  },
  "src/lib/video/ip-create.ts": {
    "previous": "2e7c6fa6d74ecfa5819abe3aac8657224fb7ed8c182bb2004b774eeaaf5cb3f4",
    "current": "b14baafbf14d38e24ad23559f63587f61b2d4437c073a93e139eeefea138f9dc"
  },
  "src/lib/video/local-cache.ts": {"previous": "793325d5a51b42d1d8546bd70935b3d197c3be7cd55f48bc875d9996df42e289", "current": "430e19ff00145683ea37978dd5706cd0aed61b43f80092c4d0154f23018fc76c"},
  "src/lib/video/save-lock.ts": {
    "previous": "0a84283f3ef47d7efe96978937b242e972b2c376b3b376dd5d5c37173c16516c",
    "current": "e62805c6baec6c83074f0ae1a3041e7f24021bc6adeb59f80ffe87f7bb3633d0"
  },
  "src/lib/video/task-localization-runner.ts": {
    "previous": "f66323dae2b4d61c5b333050c054775beaa4bf303222245c2141a755d85584e4",
    "current": "c067de826c08dc222dba63f4e6df85facf48c7a4fb2326ad5749e1985f2283e2"
  },
  "src/lib/video/thumbnail.ts": {
    "previous": "0b5acffb5c23fcfc3524f047088cfca3922e31878a8375ecd82e17869761dd01",
    "current": "346aa49c377d9f4b3ca81b31a003c08da8bef27c73ce95e65617383457671320"
  },
  // Member API approval and feedback transport share the existing persisted schema.
  "scripts/process-feedback-deliveries.ts": {
    "previous": "62c6139b8aec37456bd0a5f18bc1fcbdc406fe08cd36c9a80580442145222e27",
    "current": "be6a7519f8a0daa835de8f822b2643977f2a9b67ada681155789e55de75140f2"
  },
  // Submission receipts use their own notification type and stable ID. Older workers only consume actionable approval cards.
  "src/lib/approvals/feishu-notifications.ts": {
    "previous": "353bd5c914967faf826516111daa37e380a94450e9edcb30ff4132a1667d23b7",
    "current": "074fa7ca9d54d99caf1630bbcd5b1ba11cbb8fff9a49821fe1efbdb5dd567d3e"
  },
  "src/lib/customer-api/account-eligibility.ts": {"previous": "3fbb300a85e85277604e130df72df380ceabd6f76333a7d84fb17f8f254f9730", "current": "9ad79090aec1c5be4707c476f120659ebac953082737efdad516aeef667bd110"},
  "src/lib/feedback/retest-delivery.ts": {
    "previous": "6154e38493f6dbb1c8d8f5a85c9b04cf622fcbe016509561b796c321b62e253e",
    "current": "190073004df57c0f784f0643fbe7626baeb43d60ae501461b7f3813310e3f0ba"
  },
  "src/lib/feishu/notification-delivery.ts": {
    "previous": "32981fb03e143e466f12f32d61317ab83b76acc2152ffe851210622b2a085227",
    "current": "cf88e28eb1e2c019e25144a531d23df1b1533b96ff5c936d292e9f5d233eab30"
  },
  // Existing quote scopes retain their fingerprints when continuation is absent.
  "src/app/api/tasks/estimate/route.ts": {"previous": "98f879b36b286e022b66b0a2d96e41c8368242e93d982cf10019df46c3828404", "current": "bdfb1cd529e8ac40b68fbf0fa2d1dd3c04a04957e8a5d4e8a6118fb427a5195a"},
  "src/app/api/tools/ultimate-canvas/upload/route.ts": {
    "previous": "2358ac439fa180922051a76128dd0f003908827ba6c0439c51ed461e31e941ce",
    "current": "b154ed3302248f9fb4e3d7b4bf7976eb73acd5f370c408efc0cfbcb4a1198a2d"
  },
  // Canvas text checks the model directory before contacting the provider. The operation log keeps its existing format.
  "src/app/api/tools/ultimate-canvas/generate/route.ts": {
    "previous": "704475fe4cd8406f6debee152d5f75e67144b289d392fee974a77d43c84aae55",
    "current": "cd5f8947541d8363b31d49087334f4fc398141f4f5f4465c2b9e592b74f3fab7"
  },
  "src/lib/canvas-reference-inputs.ts": {
    "previous": "2cdb193d09efe1de84747838b69e1b021228dc37e37342cf6badd7617e94e360",
    "current": "2641f6fac409a5e87cf0f09982d23caab38d263d019e022ea76c961503d0af7e"
  },
  "src/lib/canvas-video-batches.ts": {
    "previous": "647558c66ecb95444424db34d5109b5488956f41d5fdebd205a58393e0e09f2a",
    "current": "694ecad17b54c8b0769380447e3bfbe445716c2b3e1022140dde0a962115a9bd"
  },
  // Signed download index reader only. No persisted data or account contracts.
  "src/lib/bridge/releases.ts": {
    "previous": "8938df8c8936bb941cf266c6423f3c138b780a00695bd4e99bbd60e120205dcd",
    "current": "8557a36e52b55d3ae9f20475cfd6770304468059dfb4f2b9ed8827a41d16283d"
  },
  // 0.154.0 image open API (user approved 2026-12-04): image keys are a separate product on the same customer API
  // records; old code ignores ApiKey.product / ApiQuote.product and never reads ApiImageRequest. The image studio
  // gains a customer_api headless source; existing UI-design and web image submissions keep their stored shapes.
  "prisma/migrations/20261204120000_customer_image_api/migration.sql": {
    "previous": null,
    "current": "826ee8e26fc28dddcff1836caaac18834441b9792cedd771fc03f6f5e0c29fe4"
  },
  "src/lib/customer-api/image-contracts.ts": {"previous": "69596eb2d941af24cdb8670ab1642fdebdab72282b0db58b13f05a9fec0a7edb", "current": "f48535bca87e4ebf126fcfb7f31f3a6c321cfd2b40e06fd93d94ac7f1b803e73"},
  "src/lib/image-studio/channel-selection.ts": {
    "previous": null,
    "current": "d1b9b6735a1e53c97c3f7d9fac5104ae7f68a1906b503cfba50dfbc9058852b0"
  },
  "src/lib/image-studio/channels.ts": {
    "previous": "8db041d71445a7f5c85113a10a9a4a6b3a8e597b84f291121657c1b90038e9bb",
    "current": "0857b8e34d599b677e6db0e2f410d3cbd752020a9adf2483aed2fe66be5cd8bd"
  },
  "src/lib/image-studio/quality-routing.ts": {
    "previous": "64c01e5468f89a602ebe510f4d19404be7c39f820f8175c7c5ad4db0be04dfe3",
    "current": "2aef356d1a5a69471f3ff6694a46e0fe663281b2eff9c771be3a555110dbcd0b"
  },
  "src/lib/customer-api/images.ts": {"previous": "412a869b7f5af1d80c98239d76a46e1848db66aa7d957831425b132da2b1c874", "current": "b32736d5a5e8c9c438aff8241c9d253cc6221ee61929d33fad3acae1b75eaec0"},
  "src/lib/image-studio/billing-quote-service.ts": {
    "previous": "a6c4c4f097443d1965a7cb0329b5a770eeb8fc73ada70c7d511fbf98952135df",
    "current": "aab6e17a8af22bd38fb945f2c06fb145ffd4b90327ef55e858e840f98eed402a"
  },
  "src/lib/image-studio/headless-source.ts": {"previous":"fa31adddfd74cd4d68f494a9655dab3e1e2a4595c68cc5220f7acf4979a60d83","current":"ccfa87feb73a0daecd4c8f4c48552296aeb14ed62b80494a098d0f80f3802091"},
  "src/lib/ui-design/generation.ts": {"previous":"ad4aca95b763a363f23f3b956698d3bbc51a9eabc1f02547936611bdfd1e5720","current":"51a9c1dea6ee3e17dade4aa3d09e4998057f129fa1b42d40d3eac86433a95afb"},
  // 0.155.0 works permissions, retained receipts, ranked snapshots and drained writer handoff.
  "prisma/schema.prisma": {
    "previous": "1a6106c960b86a8a73847c8c939f5e894e1d4f85136f28a626f57df10b3d71e1",
    "current": "a8aff31fff4d882970141437ce6a35381db2ae6ad95753ca9aaa8cf00eac552c"
  },
  "prisma/migrations/20261204090000_works_plaza_rebuild/migration.sql": {
    "previous": null,
    "current": "d7061bd2b934bd2694aae7199acd21f2b69cb6f9b5931bdbc7c832196ddd6550"
  },
  "scripts/process-image-studio.ts": {
    "previous": "65fc204f2d1b00d43aae408644c3b4c01ca0cfdb3a24ee11e6bd7d0a24bea0f3",
    "current": "e3b1bc58835cfe4ccb793ac295407bb974c903084fbc3dc7c7fb316bc61b62cc"
  },
  "scripts/works-recommendation-shadow.ts": {
    "previous": "a6d55bf248cd0d5737811a4e1ca1816ac90c45d18fd76dd6379d385a722217e5",
    "current": null
  },
  "src/app/api/works/project-audience/route.ts": {
    "previous": "ae26aae252460543aa5a540f7323138573bb0a72fa195ee2c8a13d106ec7dd8b",
    "current": "60fad0e551872cb464582ada3cb5eb084a82b05390c745b2ca98246522928d43"
  },
  "src/components/works/WorkDiscoveries.tsx": {
    "previous": "3392ab28798ed392a78d58381a2b29ee5bc9644c20e406fdeb0757b7c727a762",
    "current": null
  },
  "src/lib/works/access.ts": {
    "previous": "8019700fa694c03d6ab93249aabfae860ca3bc8d17b73fcd5c3855aec21d46e4",
    "current": "b3a8cfb22674976b022bb777646f2679f95e411c35778bedbbc0be774e1bc01c"
  },
  "src/lib/works/build-mode.ts": {
    "previous": null,
    "current": "e152424c6583dae83043a9d0e260c95c8cf0e3167a97d12f568484a96e57f9dd"
  },
  "src/lib/works/editorial.ts": {
    "previous": "157c3735ebfe2d48771de520bd2a1a41f0320be0d05ada0a8ae066921eda18d5",
    "current": "1d94bba440a2f4352a44b8ea377f2ac78fc97350d2dfcae97e4ad0ff209e89b0"
  },
  "src/lib/works/ingestion.ts": {
    "previous": "83fbc3e57b5627c3cfbb9cc3e99444223b7e6c495e7935b309af3b15eaeca213",
    "current": "10048cda959f5cf5072a07b6b2379dfde26b805f7f2f8b573499229fa905a93d"
  },
  "src/lib/works/lifecycle.ts": {
    "previous": "8b7b12e38b6370c338529aad9d89968ce871f5854951096016a7403a1b617ba6",
    "current": "6be3c14cf8eeb887b01f294e0b290723f9e18d89c23a5acb736738a27b942fb9"
  },
  "src/lib/works/preview-request.ts": {
    "previous": "70868e84fd2b3e4d0b392c901eee74de46f3705a0f3242c3829744f1a65b7b0b",
    "current": "e6ea200ec1e5097960259c318e50b51db7bebfba24449c6e4650fa703aaa46d1"
  },
  "src/lib/works/previews.ts": {
    "previous": "c83b297f62c0de34f8e230de4c98d1c548d5be541a2e5fd922cb33bd5a192dee",
    "current": "53e1bc540135497b498208556500234ca8b198bea45e13529998effc4feae256"
  },
  "src/lib/works/project-audience.ts": {
    "previous": "17184591a2746ead7dd1cc2f08ff92e8797f8eb9a9482eaa9943632a41f9de76",
    "current": "1f42d60c1de4e38beef2a47eee5d019cdad2c387e6a44ce5e4307a954aae2822"
  },
  "src/lib/works/query.ts": {
    "previous": "eb18449aef6b6185eddf1b3eb6fa38a874c5fc4716aa6a8c2f62b4466d35f4ef",
    "current": "cf388e36514a0f6fb3a98b2f5dabda07adc152ae3c7bd420c3b2768e02c52866"
  },
  "src/lib/works/recommendation-events.ts": {
    "previous": "d36b7291ff3d396af13fb2279452cad2ef3c11f2bc7ba4a8b4d64cddf07dd3a0",
    "current": "6f80e7f7a2d48441eaedf4c4131b5f929c040d1110817817ec74e033f386af81"
  },
  "src/lib/works/recommendation-read.ts": {
    "previous": "057357bf3305536f720a6bbddc917502d7540d9b7f82aa083eb80e54cf4d0353",
    "current": "2bb91efd53f491b302e53efd892ce2fa834a7fbb20b884eb3435a86e83831188"
  },
  "src/lib/works/recommendation-score.ts": {
    "previous": "131d37b71e1755e620fc28b6a0f47e7264e655bf09e14659a161c79379f4ff76",
    "current": "639e49411070ace23e18900d00f49349a046ce82f0f0317f24a6adc9a4205ee0"
  },
  "src/lib/works/recommendation-shadow.ts": {
    "previous": "20483db50e66bb49ee1d52ae0029da2cc11b2746c8046524c3d52b4ba906b871",
    "current": null
  },
  "src/lib/works/recommendation-sources.ts": {
    "previous": "33c7b7c06dc5e9b0594e1b4e4f5669994f26050ae6892e8e5523cc40fa685358",
    "current": "ae50d566d9e2d3f60ea93617fe3f4b2cd0812c17c7d22d3cf657ed5a704e398e"
  },
  "src/lib/works/recommendation-trial.ts": {
    "previous": "8b44565203c65083904c673d0f02b4780e2f02ca9c001be7fbdb8b79282803ea",
    "current": null
  },
  "src/lib/works/recommendation-worker.ts": {
    "previous": "04b536ce471f2ed23a96a13972ae74cda161199c72b61f64236464cdd8ea6386",
    "current": null
  },
  "src/lib/works/rollout.server.ts": {
    "previous": "d704e727cbb53baa6a063c4bf8e8bfe45382c263ebcad31cd84c283a634a47d8",
    "current": "826896e727be2adcf498076cf64a894e2f881a74b048774b999afcb65bce2554"
  },
  "src/lib/works/source-policy.ts": {
    "previous": "cd075b9254df1d9342cbe7c788da8ad7d6f696a600069872b0456a4b37b4c45a",
    "current": "a83aeef725a0e458af812803dca5b386c8d7377a1feff9d78e09b9900ae4d35a"
  },
  "src/lib/works/types.ts": {
    "previous": "f6e5a35d2954dc8b2f3d7eb3d6c46786355027d06ddb90f9d6a417d274a2fd21",
    "current": "2179d1848a0b335108f146e674701bfb1965d754a1f21fdaa8441087341ab296"
  },
  "src/lib/works/visibility.ts": {
    "previous": null,
    "current": "ec73a48298cc2a54736885b13710465cdfac8eda2315f7707590d01fd93ff592"
  },
  // Only the current document admits an explicitly invited member. Receipt and historical reads retain owner checks.
  "src/app/api/tools/ultimate-canvas/document/route.ts": {
    "previous": "deecc6e0f8b0cbab6a8a1bb8238b6b28dc1c1ea2e9a5230a3da59b84e9396aac",
    "current": "ce5392dac8ece4097f1d962fbe82ca6526e19aa59e4277a4f00d6bb4b77b1d0c"
  },
  "src/app/api/workspace/route.ts": {
    "previous": "1334abd450e2dbb74b47dee002bbbc6272db3596c54415eab44694bde24ecfbe",
    "current": "2af8540fa3ce6d710c89e46be52ea7d77eb590986ba6007e2ba59b2cf4e4035d"
  },
  // Renewal and API folders add compatible PlatformSetting and notification records.
  "src/app/api/feishu/member-api-events/route.ts": {
    "previous": null,
    "current": "c76fad97cf791aeaf84b659d52dc577103d179018e0cffa7963e4c86fa7b9fd2"
  },
  // An authorized asset's proven origin can now include its catalog model. No new state is written.
  "src/lib/assets/generation-origin.ts": {
    "previous": "6cc24559636281aabe8cee6807bb48460aec626bbd27e62f486c436e632fa0db",
    "current": "1ef10a9d1f32a8d3f44b835633af90915e00f4fd82a08e661b6a68d56652ca52"
  },
  "src/lib/customer-api/asset-folders.ts": {
    "previous": null,
    "current": "c66629073e57b29112758e5633055213855594326c1ce8bf97876c6656367e6e"
  },
  "src/lib/customer-api/member-api-renewal-delivery.ts": {"previous": "818a86d5c1155f6ce9d2318f471f3916b66a31e0867b4101a7bc42b0e9f3a1ae", "current": "4f11b06658701809c38bf4778ca743eec31135077790ae8dad9d1d361477b4b2"},
  "src/lib/customer-api/member-api-renewal.ts": {
    "previous": null,
    "current": "3e330960e754bdc37546f7bf4ab1c3cf31dbb92d2180639703fe3ac7bd66d573"
  },
  "src/lib/feishu/credit-callback.ts": {
    "previous": "76ca619cfc70127c88b6dbff505ceaa437c34e02310dfd16f4dd82fcac0d4d89",
    "current": "3ddfb6f7565bd435587559f092b57a01eee60cb905765c72a9601a3b13688255"
  },
  // 0.156.2: same queue, lease, schema and download authorization. The library adds a local-file
  // capability; both versions read the same published source fields and accept the same R2 key prefix.
  "src/app/api/assets/library/route.ts": {
    "previous": "6f5752270193fefb4b9388c18b642dc489b59d7cd07ab47eb3bcd30b561a27a7",
    "current": "306903d78511443cac58f0ecc750219ef206916a35e60a5837470c286aadc9df"
  },
  "src/app/api/video/download/[id]/route.ts": {
    "previous": "d8843ee8d603af3eadb63d17286a96b0fb22e64b7b21de9f4bae68c78cde014e",
    "current": "19451cabe5dfe114136c27ea9c7b30c4728909db98861305ecadc6c1f65e3de8"
  },
  "src/lib/assets/public-storage.ts": {
    "previous": "925729b28d57523fdb3f64d099c44a6c7eab0ceecd0a5aac366ac316679cc150",
    "current": "13a604ccf78d23e973825107cd3f41963939aba9c0922e2502e556e3112e463e"
  },
  "src/lib/video/bulk-download.ts": {"previous": "a820ec0f49349710ef81a5ae4c21a07ad75a1f02d6290b145b57cd13c4dff119", "current": "c4c61a40ed9feae29d0466c2bb0bf02b2a6a75e256ddb9e8a198a414bc052b16"},
  "src/lib/video/delivery-diagnostic.ts": {
    "previous": null,
    "current": "c26c6a228866d629759fde74f40f75242740b686002fbe1b9dfda2bf75033a75"
  },
  "src/lib/video/delivery-queue.ts": {
    "previous": "83d4a841418988412a016fa8ad48af4c6a34dd5817176c6166d3765b444d7d0a",
    "current": "626f1ca8c316afb02540924729467be4777aff8966233b92aed44672f14e9ba2"
  },
  "src/lib/video/delivery-worker.ts": {"previous": "e0f9005e20a74d8753cb36d344f4162c379c8c2bd4c7159840754e466693fa55", "current": "3bb0c7c41c77cb64aa4d005e794185db81ab49dd0ab2986c7ee94811b5363a3b"},
  "src/lib/video/media-ingest.ts": {
    "previous": "024ffab4bf1eb828ca229e4cad5675ce57eb08b9e007e3638cb617e97e9c9bfd",
    "current": "77085d73c9e6b71c7a10b946d06268eec2fb5463be9061d21419e0a6c953aff5"
  },
  "src/lib/video/public-delivery.ts": {
    "previous": "ca9c795d21884f0310a40d597a6c6108a64333c34338ee41c1f7490f1ddc7d6f",
    "current": "cd14a26d277f33e440ee7b3d2e5a5318e457b0ba8622c4051a1fb303e52bf1c9"
  },
  "src/lib/video/r2-video-original.ts": {
    "previous": null,
    "current": "42edf4260228efb0066461fd4f363869c6ac0e464f5c993d98fe7f3c52aff08b"
  },
  "src/lib/video/saved-original.ts": {
    "previous": "2320a6fa5f1912387a6dbd14c0992ffaa28856e5318a3c9f705161f56c77dc45",
    "current": "7ba14c7c73cf35fdc957e9abce17393a51a18a7daee37ada8c21e8691f333427"
  },
  "src/lib/customer-api/ordinary-create.server.ts": {
    "previous": null,
    "current": "fa65106ddbb88dc45f7043bedec20ae24103afa5ea2b09a53d8b773a7cb8cd04"
  },
  "src/lib/avatar-random/handoff.ts": {
    "previous": "3f1e0cb75ca1bcd3a3282e5bd36b1a8fea4acbf4038b75b30205935d273e979e",
    "current": "19a2a51f8d426ae0eaf597da007a9d2206d5208dbe3b9e0723dd2204af89e5d4"
  },
  "src/lib/tools/formlab/api.mjs": {"previous": "c96216d4e18a8ff17cce9cee6abd25d3bd174566525cc5ea8dc62ee1eed62435", "current": "3e9a8706719f609f41a87b3bad281959bfe17045b78f0cd10167924ac2a0d027"},
  "src/app/api/tools/formlab/[action]/route.ts": {"previous":"aa98082570641899236ebf2e179dcb006e06399190e7567ed8b3e79970caf944","current":"a813322ed7e6a55465cc4257829585eb5b8909cbf15f30140baa57664332079d"},
  "src/lib/tools/formlab/member-3d.ts": {"previous": "7062bb89495413288c7763164676cde2ed808e1fc0605c9d17a918458b63746e", "current": "4bab3c55f4c8c9e23bd49f6e2ddbc717665b040131d0460aace9c25cf1436742"},
  "src/lib/tools/formlab/connector-archive.mjs": {
    "previous": null,
    "current": "bf5d46254ec36b4fcf4d0f7bffe82a6da89e372cd7c5017d7f2106cdfa09df98"
  },
  "src/lib/tools/formlab/connector/Start-FormLab-Connector.cmd": {
    "previous": null,
    "current": "16f5f5650e8ccb080012fc9b16b97040edc067d09595c1d97cf0c4562eeb4010"
  },
  "src/lib/tools/formlab/connector/formlab-tuanjie-connector.mjs": {
    "previous": null,
    "current": "bc54387ca7e9bea1070b8c01abdd0b3da96596989bc1cff2d8de07cdc3f49e1f"
  },
  "src/lib/tools/formlab/connector/tuanjie-projects.mjs": {
    "previous": null,
    "current": "ebd7e2106b607c69508895d67f1faf367a299f31237d4a3ccfd3d705b1a97a9f"
  },
  "src/lib/tools/formlab/connector/FormLabSceneImport.cs": {
    "previous": null,
    "current": "930e7c6072e1e26cf9ede45b33fe39ca7b345db069ed2861a67c13de67cd313a"
  },
  "src/lib/works/media.ts": {
    "previous": "59b37e80ad6b827934af49972e78063869e24559a7893187007f4aca20a7219f",
    "current": "7dbf61397b75b5afd0e030cfa2010646afb0601e482f5f804f8ef8d70646870f"
  },
  "src/lib/works/video-source.ts": {
    "previous": null,
    "current": "c649c7a782975377ac6674a3dcaaf534b13a3a5c9f78f805793e95fb88f609aa"
  },
  "src/app/api/admin/feedback/route.ts": {
    "previous": "ea1ac931f0a078ed3e68b8a4125a20768e8dc316a72167221e23207b8f6b34ca",
    "current": "4d18857be557cea02e393575b4491fc7120f7232e8293dcf0caf5909770ab64b"
  },
  "src/app/api/admin/tasks/[id]/submission/route.ts": {
    "previous": "56d3bd416783e7f5951217bb2a50c150daf091a65d35fecad1fb5258dd865e30",
    "current": "28208a7e3c94c51445536c2becdb34dccfd80d6b75fbd1481c3ceb230808f98c"
  },
  "src/app/api/admin/video-attention/[id]/retry/route.ts": {
    "previous": null,
    "current": "3d9d156a5cd6a50f181a3a7bdbdf5668d187eeb764b36eac2b0e8c826fed5a0e"
  },
  "src/app/api/admin/video-attention/route.ts": {
    "previous": "926f9a3751928276be41a64690e5a2ee5287ef56c95b3cfc76f2bbc3f6b10515",
    "current": "f44776c3b9dd643ab3a8b8e94c0dc8bf0918557873ce8fe7b7d23e6c04824d68"
  },
  "src/lib/feedback/pdf.ts": {
    "previous": "01a21aa00bba6b99f84c569f81c177919067d2604dddcf2411344935a66fd54e",
    "current": "f6ebd34da1bb8eb87acd35f67e5c690b847334d004c543e7ddf31518dc37cde8"
  },
  "src/lib/feedback/submission-client.ts": {
    "previous": "a138e1a413913d9f13527275126022a0156a6d4dbde81f21cb320e98f96e4409",
    "current": "3df4e53927b3fc22525fd6cbfebf2d511ed445eb02ef1dc2915ebb4a96a605b8"
  },
  "src/lib/generation-retry/video-reconciliation.ts": {"previous": "809e50fe0d0009fa1649ddb4fd98a992ba9a9ed359d109460dec3392a6ea7fec", "current": "964b8f390e3ed18d87ee5b80bccb1d777a4c667960318884952f1016b6cce76e"},
  "src/lib/video/refund-notice.ts": {
    "previous": null,
    "current": "43c4a03ae65d749ccd30ae9c05ca0a6a3c3490709538d31ea8ad1310fce95f13"
  },
  "src/lib/video/task-attention.ts": {
    "previous": "fab53ce50017ee0347d3134a67624a09f7637d50371cc8093e81b41bf04182dd",
    "current": "3d670ad0ba4851156320cba76577d822a7650fe3cb7fd69a41dcdd17ad18bfa5"
  },
  "package.json": {"previous": "22ecb587ca98708eca9f51965f8235dd90a4402a0a4ed3788c3354ae3c5212ae", "current": "213eb4b11f8ca21850d441f62dd11af9876b7ec0376e8daa5883e0abc5b0edca"},
  "package-lock.json": {"previous": "914ce0517c4cc5107f125b6e48914d25c3b307c7da63a6e1412bccb5cfee8611", "current": "1699abf68c004e77ddc0298914a4afea4d92c806c5945819a89fb86df96b48d9"},
  "scripts/process-periodic-credits.ts": {
    "previous": "d9607c4c7dec84f94934a459e186e10e2b569639158886001a04b144c005ebce",
    "current": "cd2929460dd2888d477801357c948133fb32a538154c96cf399ab712e14da0af"
  },
  "src/lib/works/media.ts": {
    "previous": "59b37e80ad6b827934af49972e78063869e24559a7893187007f4aca20a7219f",
    "current": "7dbf61397b75b5afd0e030cfa2010646afb0601e482f5f804f8ef8d70646870f"
  },
  "src/lib/works/client.ts": {
    "previous": "5e16a80167f22446f5b172db7849315cdd35b749d00bf2b734928c6c0e4a39a3",
    "current": "29f764e50db59b91bcf04db606a722c02cbf656cf7fb61d67691fb6025f1b0c9"
  },
  "src/lib/model3d/schema.ts": {
    "previous": null,
    "current": "f2d697e6f2fdab588edf4f2db8267197095b2649e975892f457f265c3d8eeba8"
  },
  "src/lib/model3d/contract.ts": {
    "previous": "2415d754c174eb0d6f788d8481516bbee390f44f03517cb592924ce1032b405a",
    "current": "17228b2c8519333fce6cab0754e708b5cf877124323bb9a3c592df321d51501d"
  },
  "src/lib/model3d/settings.ts": {
    "previous": "57affe8976b53228d9c9ed28a50a9ecabc9cf36b06bc192a1b9caa217c38257b",
    "current": "73ae6a34d2a6d8fe0b94ad5e5a123eac6aff5f089033f99d0a01a95c4f4e54b5"
  },
  "src/lib/model3d/storage.ts": {
    "previous": "606ba86a3f2a43211a8f053f2770357368bba64c3f9fcbca0c3a55c8dde1eb9d",
    "current": "c826c77c58a5e472a261c4791041e381ace149294d1aab17a2afc4557ed83642"
  },
  "src/lib/model3d/tasks.ts": {"previous": "1433b8a14b6560e70e6be95308d59d984a3f394ab4639297519c83b81a0e825d", "current": "ea4df94f1c907ae04ab37a9143949c1f04e927860dac423e7eb384eb801a724d"},
  "src/lib/model3d/runner.ts": {"previous": "eb374763fdcb870252e20e0e2dab1122d83b7193169af1dec05a77d75b1b568c", "current": "fdcd30c62c4f22960903ba0213eeccb6768e0dd44fecf1e973c4a91258354e3f"},
  "src/app/api/v1/3d/tasks/route.ts": {
    "previous": null,
    "current": "5abc3006882bc1b392b6b2eaa792e7a4ea0e6c989353eafd907ddc6d66201f79"
  },
  "src/app/api/v1/3d/tasks/[id]/route.ts": {
    "previous": null,
    "current": "7222bc624ad1e151713fa8ae168846e605e1de71953e3e9f6921f06650f138c8"
  },
  "src/app/api/v1/3d/tasks/[id]/cancel/route.ts": {
    "previous": null,
    "current": "7a64fd3385510d0b9b41d434d87c4924230efec89da512a0226de78474ef15ec"
  },
  "src/app/api/v1/3d/tasks/[id]/files/[format]/route.ts": {
    "previous": null,
    "current": "86ac6d0e51bbd6b8c295162b0e42e3422db5a3facf1062a6cfc2d5587b84b2ed"
  },
  "src/app/api/v1/3d/quotes/route.ts": {
    "previous": null,
    "current": "9b44286190453312f092965ca8bf132fa0e9a1512085d37f3266e2e71332f300"
  },
  "src/app/api/v1/3d/models/route.ts": {
    "previous": "3e8be1f2bdd199deb41063a40f9cdcab14f37e2ee56d8fa5705ee3f91c26f406",
    "current": "c8b42b260745066fcae4894ebe5e949d3034bf7a76cc40c8cb58ddb8f3cf1133"
  },
  "src/app/api/v1/3d/requests/[id]/route.ts": {
    "previous": null,
    "current": "6a656fedaa305b21ea3eaab9d9356e4e79283225ed955a5ce3086b2bdc2a4a77"
  },
  "src/app/api/internal/model3d-runner/fail/route.ts": {
    "previous": null,
    "current": "f72d44dc6317bfa1da945356bf2690633579d09740dd98aa30a708beba1cfb83"
  },
  "src/app/api/internal/model3d-runner/complete/route.ts": {
    "previous": null,
    "current": "d045b5ae6ad6f25222efba90672d98d24eabf052c524b244e1dbc7c1e7d40ff6"
  },
  "src/app/api/internal/model3d-runner/heartbeat/route.ts": {
    "previous": null,
    "current": "546e7c1367f50ae4597155adfe2f53c974c4782184a82d1f99a858ac5354b767"
  },
  "src/app/api/internal/model3d-runner/claim/route.ts": {"previous": "8cbfef392b4156904fd54ff43d75b92c7472c457672bfaf9203c1a50747878c2", "current": "ae751b345c40bb2a71346893b0a823ca9f0b4b427f6d20cd9c8bf68fbebbbef1"},
  "src/app/api/internal/model3d-runner/inputs/[taskId]/[assetId]/route.ts": {
    "previous": null,
    "current": "8f736171f57d375fed35d738eadf2314ff75c7731270235049e8edc8fa5a3a2b"
  },
  "src/app/api/admin/model3d/settings/route.ts": {
    "previous": null,
    "current": "e73d193c3548ed07e9925a152f2134a9bb73ed1fd04a643d6f93d46df92e839c"
  },
  "prisma/migrations/20261210090000_model3d_member_api/migration.sql": {
    "previous": null,
    "current": "bd7acac06fc261ca5bf0796bea0d7e3a848c210b05567df2d6cdcf6115420ca5"
  },
  "src/lib/release.ts": {
    "previous": "ad2df5bfc90112fda85750e35d4b825243d43851a7f159a633103fd4f29c1ef5",
    "current": "b72a0d6baee7faa059777316e1473ca2d7624244b96ae7aa954bbcbfd80ce343"
  },
  "src/app/api/tasks/[id]/versions/route.ts": {
    "previous": "326b068548f46058ae1db921dd5532edd714dffb38b97be132f24664737fa937",
    "current": "33e9095af277a3c8c567622f16a18a9f3b6eeba0300632ec1b4c512f4a3497af"
  },
  "src/lib/creation/lineage.ts": {
    "previous": "c02f4af02374732e4d3e08ad8ee447caa058bd90011dcb524432091d00115546",
    "current": "fdb7c9561d5bdca58c136c9bc2489abf2fd69e473890c0206e41c5f7087931ff"
  },
  "src/lib/video/task-thumbnail-projection.ts": {
    "previous": "9244b1d34439e9009c6379346b86cbe3ae227c3bf2a1b136a0ef00cd645531bc",
    "current": "d2822363486a2b90d6ca2fe40fb0b5facf21de9fcabda1813763e74d2cb86eff"
  },
  "src/lib/provider/reference-image-transport.ts": {
    "previous": "a7c621039e31cef13cd8986125c1801d6d82820db6e07a93c64dc1b88f890fdd",
    "current": "07d7fc24169a3f2443c906da344ee8632e3c6d5bba8a7e98bfcc1d4b6991cc70"
  },
  "src/lib/provider/reference-image-delivery.server.ts": {
    "previous": null,
    "current": "60414cdb85752c5d7ebe90eb18d96a468fecc09a63e65ae277724a23bd7d5fb4"
  },
  "src/app/api/tasks/enhance-video/create/route.ts": {
    "previous": "93a138391021a164098ae93a66668d257942890ba763c45c6d3f7180747f7147",
    "current": "51cc724752ef03443fff16eb05c5397ba787344ce1ea1ac85dda61e2316951c7"
  },
  "src/app/api/v1/video/download/[id]/route.ts": {
    "previous": null,
    "current": "1fb217284635c38e6b7762516154a6b5d9a118b84c7e4c2ab3d7a27ee0e23f96"
  },
  "src/lib/video/upscale-download-grants.ts": {
    "previous": null,
    "current": "d4cc842090f001315113a2dfc33640c8d6a07009068a07bb3246b7e8a12a4e80"
  },
  "scripts/process-video-delivery-jobs.ts": {
    "previous": "2c5c6716a4b7943ca33f518ffd4c3976085e62dd56775e669942ac70f483f420",
    "current": "b18c92b2390204464898efecedae1d144c01d663cd54c06f38c68ef012ee58c1"
  },
  "src/app/api/works/operations/[requestId]/route.ts": {
    "previous": "a0613ec46ca2c3a990cfa6aef531f99d189d9a255a0a259688e9ae518435ee75",
    "current": "bdabec4e48f32a92be71c394251a3472f11241ca9151b3949a74f4dd532aff83"
  },
  "src/lib/video/original-proof.ts": {
    "previous": null,
    "current": "f5546fac69707fcb6153fd829095c3f707215e140940fe159c2ba6de010cd253"
  },
  "src/lib/video/reconcile-delivery.ts": {
    "previous": "86e97f9220d3ed430522bb49fcf834a87dedfb578e5f43d6ff7880d2fcbcca19",
    "current": "f0f7553cd00dfc0d2b4bf98369b1b1e60a7d9c75c30dd46446bc94ff6552b75b"
  },
  "src/lib/video/reconciliation-policy.ts": {
    "previous": null,
    "current": "aa55dec7bad3917b3e6d5ff9fd9d69f2898e05bdc7822fb1c3f16f878697b27c"
  },
  "src/lib/works/operations.ts": {
    "previous": "028d6a4935759667cc01dac65decc816bc4756b5387828597c024c4fb16e96cd",
    "current": "8dd8a3ce13864b8d086320368aa339af88941bcaffeb839e0b7db4a2d5eefaa0"
  },
  "src/app/api/video/list/route.ts": {
    "previous": "7f432e674be7e8c21130cc34f0ef3bbdc85078c3bfe7284f068f3da0f03ea748",
    "current": "df4660a0e472dc707552ff9c35f6b8d5d2c0cc8094c37ef100ee9da186e137ea"
  },
  "src/lib/customer-api/video-create-errors.ts": {
    "previous": null,
    "current": "33d21004e1e9febfe95fc01b73e8873f98428edf60d0686ddd378420e471519a"
  },
  "src/lib/video/recent-task-filters.ts": {
    "previous": null,
    "current": "766465206ca8f5975ff86337791da1941496ed2fb07ef372e7b1e0774730eb3b"
  },
  "src/lib/customer-api/member-key-secret.ts": {
    "previous": null,
    "current": "85f94cd5be8b6711620dc297fb9ef5eec3c88501269b62e92a920181e2844484"
  },
  "src/app/api/v1/route.ts": {
    "previous": null,
    "current": "689463e11ea8091d0141bb3ec5fa34b7cfaec9ff6ffdb043aded4447d9ea7bfa"
  },
  "src/app/api/v1/images/route.ts": {
    "previous": null,
    "current": "b1fe273576db79187ddb90f6dd9ed450e09ccd645baa55298ecbc3306a84a1a0"
  },
  "src/app/api/v1/3d/route.ts": {
    "previous": null,
    "current": "b1fe273576db79187ddb90f6dd9ed450e09ccd645baa55298ecbc3306a84a1a0"
  },
  "src/app/api/v1/openapi.json/route.ts": {
    "previous": null,
    "current": "b1fe273576db79187ddb90f6dd9ed450e09ccd645baa55298ecbc3306a84a1a0"
  },
  // CX 飞书身份转交复用现有会话和数据表；旧进程无需读取新凭证。
  "src/app/api/auth/cx-handoff/route.ts": {
    "previous": null,
    "current": "e2fcfd17b016f19fd13df4b07812c680ef43a00463145f485aa8b5038661f628"
  },
  "src/app/api/auth/cx-handoff/redeem/route.ts": {
    "previous": null,
    "current": "013ba01227bc44d027841be3b5584efae68883535fcaa5893865a35d5abd5cc0"
  },
  "src/lib/auth/cx-handoff.ts": {
    "previous": null,
    "current": "be036a0d33fd189ee773b8fbfbaf080a5649207ca886a0108921f23c9329c6d8"
  },
  // 资产显式复用使用独立的浏览器草稿，服务端回执沿原契约读取。
  "src/lib/hooks/use-creation-context.ts": {
    "previous": "4e9c8ef6e52442016100ed2e9749746f0b362d37e22bb4c37e511cda8bea8cf5",
    "current": "7ffaf399d393a7482b033e622e65103ab1e96551cda2de630325b2ba9570aede"
  },
  "src/lib/navigation/task-reuse-intent.ts": {
    "previous": "d3276eebc46598eca4da8584cfcf778eed40156f48cf31ad8d72c1780d5ee7df",
    "current": "ca20a51e69f3af067c6cf697a6a0183b922484eec6b72462094f7df99beabe17"
  },
  "src/lib/navigation/task-reuse.ts": {
    "previous": "dfa5cd7bb7cad97a254429cfb35885b2335733a719bb2e3619ef3f9bedea1a35",
    "current": "2ffd68c1c28e37a786ec8808921815172a7d3c13710e54b341b59b8831a97a5d"
  },
  // AI Skills use additive storage and retain the existing generation and delivery protocols.
  "prisma/migrations/20261214090000_ai_skill_platform/migration.sql": {
    "previous": null,
    "current": "e22e7e07ddb4937cbb6b5de4c0e20f8338d6aab3adee1b742ab2782697dd8a85"
  },
  "prisma/migrations/20261214100000_ai_skill_reasoning/migration.sql": {
    "previous": null,
    "current": "fa2687b82cba098c0478ff2aec3cafe05e2a465fc81bb464eb94eb1e6fcee1f7"
  },
  "prisma/migrations/20261215100000_ai_skill_v1/migration.sql": {
    "previous": null,
    "current": "e43199be7f29d569c8edb6709c19085b13ad019161a8b9f032771cb6f80ed0b9"
  },
  "prisma/migrations/20261215102500_ai_skill_test_cases/migration.sql": {
    "previous": null,
    "current": "3a4f71708b29bb3e5e74e1058686ee26f77b41e810837f15afc5ebf14a38e2e5"
  },
  "src/app/api/auth/me/route.ts": {
    "previous": "b0c744c62e62c9042946dad25222ad142e41376cdb0234b30a90f6ee58837f24",
    "current": "de66b2056a8a6ee8d7608990464a3f6acc9e78ce96ef4605d5beef5da67985e2"
  },
  "src/app/api/prompt-optimizations/[id]/route.ts": {
    "previous": null,
    "current": "a91e06c0d1acdcea64cc054d4874febb94b7a8550628e9abb50320c8cb8c5dba"
  },
  "src/app/api/prompt-optimizations/feedback/route.ts": {
    "previous": null,
    "current": "19fa1b14aff911d400dfe3009cc159ea61b19cd928779ea7377c42819956ea64"
  },
  "src/app/api/prompt-optimizations/route.ts": {
    "previous": null,
    "current": "db055f5ed9f14a4118463ca1fe11547f752e88939acc8a4bbbc0213891dddb1a"
  },
  "src/app/api/skill-runs/[id]/route.ts": {
    "previous": null,
    "current": "5f5015cafa0f1b06941734cac98198a99ac57c2f14857dd86776d97141d4d9a9"
  },
  "src/app/api/skill-runs/route.ts": {
    "previous": null,
    "current": "d813dcd4f13dee49bf77bea00dce63516fecb22e3c15f590a2d58e9ca9518818"
  },
  "src/app/api/skills/[id]/route.ts": {
    "previous": "41eff8dc1d4263e02f2c5a759b53279d76cd5131c7b5bd01fbd1afa3e2210a2a",
    "current": "2263b52dcfb3dd14f25ba80cb443789cc624040f29643e7a90d50983196a908f"
  },
  "src/app/api/skills/match/route.ts": {
    "previous": null,
    "current": "67f66e0926c1d37b833e39461b825bc80b351216ecfdb262fac062e46b206653"
  },
  "src/app/api/skills/route.ts": {
    "previous": "bf60ff8e510b381295525e865204ef87259200c7131e2ede9149b55046ff6427",
    "current": "0dbb63fd6ded49d1f8737b4c31df3524f0dcc3fd99d573f4eab9795fb6305494"
  },
  "src/lib/ai-skills/access.server.ts": {
    "previous": null,
    "current": "5f543785cfc336c59a4bdf7d9762984b64c7256b05c6f36d0f15b048813c6ce3"
  },
  "src/lib/ai-skills/build-mode.ts": {
    "previous": null,
    "current": "df2e3925c8c08d65068db4e7dfe404f2a028703a65233562aca7bb54c6696301"
  },
  "src/lib/ai-skills/definition.ts": {
    "previous": "83b5a6e88ec580cce43b61bb33b40efa9d1e39ae407c33d9eb9171fa5a75dbf7",
    "current": "2d11fa3b2b2e50e40a006f1bb1ab14c10411008eca024dd7f66e0b8629cf533e"
  },
  "src/lib/ai-skills/http.ts": {
    "previous": "0c4068af5bf02670901cd0cb9b1410b451296052a57db127225e593764575bd9",
    "current": "5e2277aef07c9b6a8fb950cb06fad36a46797431844bd8bb72d976f249259af3"
  },
  "src/lib/ai-skills/limits.ts": {
    "previous": null,
    "current": "47524dacde39f305dac59785b2f1d37fbb4bbceb638d86f81b5400cd6393ec25"
  },
  "src/lib/ai-skills/model-options.ts": {
    "previous": null,
    "current": "5cb846cc5038ccc28e7e456ebc8869a0c458ca2731dc4d8e9df3a9896c194d09"
  },
  "src/lib/ai-skills/prompt-optimization-contract.ts": {
    "previous": null,
    "current": "561b9fa3b0a37c11d84895d78b1faebd29b30e7c37031b0e845425d49e5ec4cf"
  },
  "src/lib/ai-skills/prompt-optimization.ts": {
    "previous": null,
    "current": "5396b410ce154131137e7dd0de38f167bbb841cf66950013541a3f604d81fe0f"
  },
  "src/lib/ai-skills/registry.ts": {
    "previous": null,
    "current": "43d5ce21b8e89fe506c5fd422228d07d8271f218a57cba150e074e82daca84df"
  },
  "src/lib/ai-skills/runs.ts": {
    "previous": null,
    "current": "f0bd2524297aaaed271acf5389f5f588becc1b1cec7cd0dd63b6e50c614dc899"
  },
  "src/lib/context/AppSessionContext.tsx": {
    "previous": "9a3a3b1ea8f18fe39226445e2139f62316fdcb14a7b800ce9e745120142ccbb2",
    "current": "ac5984d6e0b534fb2db544f3ca3c90580d12458ece46eb6bb3775793019cd39e"
  },
  "src/lib/integrations/musk.ts": {
    "previous": "5bcda593e5f797457e6d6dc3d661371f053ef013de249f44c3840615dc76195e",
    "current": "ecf5959f344938755a212045362025f98611c8ebefe22b74c122e920d3b372ab"
  },
  "src/lib/video/prompt-groups.server.ts": {
    "previous": "8f205b9f5704c7b2b423f193e4cf73bb6772a9ecc7e620875e5d541c1ca502c4",
    "current": "3f4c66adfae425430b3b9a0d6118d42ed0875bab995e94ca7c2ad7e31c2ac82b"
  },
  "src/app/api/llm/models/route.ts": {
    "previous": "ad98c30ccf18d2dfc39bf8c99eae67173b05afb54244801b4ff8184ab44cffa3",
    "current": "3b4b9321cd74a33ea44a9f5d9e75bde1b540db6bfbbf7f7e77a09ded840c221c"
  },
  "src/lib/security/private-prompt-send.server.ts": {
    "previous": "5fd1c0e9f096069976ce746b27969cfa3246393d62e62ef8a7eff41c73ed6130",
    "current": "fdace42712367e8b54e9c4ad785f604acd9e23bdcfa59096ddf7eb712993521e"
  },
  "src/lib/video/feishu-delivery.ts": {
    "previous": "3d87df77a384d5aca912b28af0e342ddab4973500586d448d7bfb7734ea43751",
    "current": "0057ed0b247d24ad0da6ef0ad516a144108b5cba480e83f04a4bbf89d08a1b8c"
  },
  "src/app/api/loop/heartbeat/route.ts": {
    "previous": "f2de0cead7c5e5ad858f9c749e3986f2a01f2b71ae5020ef14591d307b553f7d",
    "current": "e7a9f118470fe3235ead97c5c3253371830c9150fae4619dbc69d0dacc9d55aa"
  },
  "src/app/api/loop/replies/route.ts": {
    "previous": null,
    "current": "cb22c40b77c9244a5ea427c5d8c60253f9cc72f86af0abb81e2c5aeed2135e39"
  },
  "src/app/api/loop/requests/route.ts": {
    "previous": null,
    "current": "a99d6a4193fb38b436928eea95cbc1533301355bc0915b6144983c59fe4120f8"
  },
  "src/lib/loop/api.ts": {
    "previous": null,
    "current": "b4c979a0597ce7f8cc4333524d1119e8cc562be4c6df81af6cf63caeec7300f3"
  },
  "src/lib/loop/delivery.ts": {
    "previous": "30f848b94f40124a493a59a4e04eb80111ca5fc5e8133a530bb994eb5ba55477",
    "current": "67008151d27a7cbec8075cdfae728d8474245110fecf01074d259c067f8a38d1"
  },
  "src/lib/loop/media.ts": {
    "previous": null,
    "current": "61290f01b81b6abfecae7c7e4927822cc99e0006f320971c1f6fe050851e1b1f"
  },
  "src/lib/loop/heading.ts": {
    "previous": null,
    "current": "b0f8939a96da7bdea107bebd59fb42f58bc9b2048556ab741cbd00c9ce5812c5"
  },
  "src/app/api/admin/integrations/seedance-ark/route.ts": {"previous": "7954d9ee70b82aeae3be33ab5f39937249c69eedf0dfcaf3195a6aa8fe7ebc2a", "current": "8426cdd2ba506cfb63e0ce867fea9bc27db6b605ec1d472c170c7c37e4ba4366"},
  "src/lib/integrations/seedance-ark.ts": {"previous": "442e1dea9d5010d2820f2ea69deacb19b0283e35dc31a2f76b7bd70eb3e3cc34", "current": "7870d8ee342aaa1dfd28115c2a2e62fe22dc6eadac4177f39ffdc20d525fa755"},
  "src/lib/pricing/catalog.ts": {"previous": "96f21c4130b7a1f6a603baa3179242bdf42927c1e0959859b4136a7078952df2", "current": "669aaf73eaaf6676db3538943028572b33920f3a8f35dd8a00f4158312ed1b1d"},
  "src/lib/pricing/image-menu-inputs.ts": {"previous": "ef048bc73a56bf7a109673df46e0417c30f9f488c2a4fd279c071397fc64c91d", "current": "9fcc8df17acc3ccce0fa86227538a3238039f962d777ca59761177fc1ce614da"},
  "src/lib/pricing/pricing-authoring.ts": {"previous": "ebbd9ff2cc3255f6766421857613a07be7d1b56e89fab7d91ae39208663620b1", "current": "5cfc10d946023abf0530cac7b193aad4e8911ea616cb23d83ad7708cb0a8fefa"},
  "src/lib/provider/seedance-ark.ts": {"previous": "5613de3e2629a82ef37ec312c8ec133798d5a372124875e59f14c503a31c01e8", "current": "4e4b635f4f44ab73f6ba4bb9504e187771055fbeaf4926a09b6649e464ee7175"},
  "src/lib/provider/seedance-models.ts": {"previous": "7379ad52698155f0436d06752d1f1187f4b9c0b415a294503cf9a69e372b0236", "current": "25daf0054fbedc970750daeccb138366db54bf94dedbc7399fe95054d2589b4b"},
  "src/app/api/avatar-studio/route.ts": {"previous": "8d0cc6c527dec4cba79c6b34956960c8bc22812bf8891fb9df2640282ec85f9a", "current": "6fbae8348aa8b4ecacdd1292f72c545ab76149b5307eb4d0f3bcb8319efbb7d6"},
  "src/app/api/tools/ultimate-canvas/styles/results/route.ts": {"previous": "15371b05413feefdc1d9adc742c73f80dbb2a72f333939171fd108ab09d5f722", "current": "e3a19c623f4e91c2afdbd1b3761dc4cd8c530d0d3338c87bed8f62ffea76210e"},
  "src/lib/character-lab/service.ts": {"previous": "aa37980cc0db02fd0e1063a842d8bcb66f6776ca3bce20a734a8fa80932f0add", "current": "9b97dc670457634bcd99a16ab7ffaeb7a757bc3f154a91c2b5c7c541144b2b65"},
  "src/lib/generation-retry/image.ts": {"previous": "d9a21b5f3a613c53e645e97b5c41faf0cbf28948a11131dc0a83094d460250ec", "current": "838abf6c5e334fafbece0eed5db32d9460c8076d0546080c1e90ddb82e6d6cf3"},
  "src/lib/image-studio/batches.ts": {"previous": "9bb3eaeafbebd136ba17fde56be58ced1d25d67dbd52d5de609c5bf79295f516", "current": "59a4240ae983eb7b1e10814f853cfc07c427ba41ade234e726ce10ad2f153ffa"},
  "src/lib/image-studio/external-task-projection.ts": {"previous": "4e88710ba7ca527cee4e4f5e81cb7391312946d047ed3e3f3a7b517831909ed6", "current": "4a92c1112209c50555bd73574e2719c2aaf8b9f6f94f01d65b9d2e0e343497e4"},
  "src/lib/image-studio/image-issue.cjs": {"previous": "39c1ce8b8091e3a10d511d4888f06763ac8679e3395ed4340cf661eb5517acd8", "current": "52a1f4a5fb6af7ff20352021bc33ea0a61f99d825f863a243d50cf7f02843aed"},
  "src/lib/image-studio/provider.ts": {"previous": "fb6939d38234744bd38e087177bcaba84be91d5ffb3318e9946d13ddb6fd034f", "current": "d41c84b6dd53fab72bbd3571814c5179f22defe4bcbf4dfcbb8159454aff2281"},
  "src/app/api/admin/image-studio/tasks/route.ts": {"previous": "b1e1d5b012a1fbe094ca90b2a5ce83a0f45776230a92a23321160f0e917f6681", "current": "985856cdb96b47f7874af9df2be6a3130da3584af248cc137994e326b3a049fd"},
  "src/lib/image-studio/provider-error-evidence.ts": {"previous": "2776c0cd03e87e2011ed32be7a983b5330375e86cf481aec39382cbd4c6fe7bd", "current": "f7ee0cc8ce4f08ccc41089121176f954dfda69ffd8138f198f7ba6f16e8b613d"}
};
