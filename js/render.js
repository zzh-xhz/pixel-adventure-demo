(function (global) {
  'use strict';

  const E = global.Engine;
  const T = E.TILE;
  const TU = (global.Config && global.Config.TUNING) || {};
  const GHOST_ALPHA = TU.inactiveAlpha == null ? 0.25 : TU.inactiveAlpha;

  const THEMES = {
    grass:  { sky: '#5c94fc', far: '#7fb4ff', hill: '#48b848', hill2: '#2f9e42', bush: '#3cb84a', cloud: '#ffffff', g: '#8ce05a', G: '#3ba832', p: '#d07a38', P: '#8f451a', h: '#f0a468', b: '#c86a2c', B: '#7a3c14', s: '#b0bcd4', S: '#5e6a84', H: '#e6ecf8', t: '#2bb84a', T: '#12682b', l: '#8cf49a', c: '#ffd84d', C: '#fff4a8', d: '#c98410', x: '#b87b4a', X: '#6e4525', a: '#3a9cf0', A: '#a8e2ff', v: '#ff5a2c', k: '#1a1520' },
    cave:   { sky: '#141a30', far: '#1d2542', hill: '#2a3354', hill2: '#222945', bush: '#364066', cloud: '#3a4468', g: '#a0a9cc', G: '#5c6484', p: '#5c6484', P: '#333a54', h: '#8e98bc', b: '#6d587c', B: '#3f304a', s: '#7680a0', S: '#414a66', H: '#b8c2df', t: '#2f9e72', T: '#145c42', l: '#7fe8c0', c: '#ffd84d', C: '#fff4a8', d: '#c98410', x: '#8e6a4a', X: '#4f3622', a: '#3a72c0', A: '#8cc4f4', v: '#ff6b2c', k: '#0d1020' },
    sky:    { sky: '#6ec6ff', far: '#a2e0ff', hill: '#b9e6ff', hill2: '#91d1f7', bush: '#6ed06a', cloud: '#ffffff', g: '#9ae86a', G: '#48a83a', p: '#d69a54', P: '#8e5626', h: '#f2c284', b: '#d08042', B: '#8a4a1e', s: '#c2cee4', S: '#7886a6', H: '#f0f6ff', t: '#2bb84a', T: '#12682b', l: '#8cf49a', c: '#ffd84d', C: '#fff4a8', d: '#c98410', x: '#b87b4a', X: '#6e4525', a: '#56b6ff', A: '#c8f0ff', v: '#ff5a2c', k: '#1a1520' },
    desert: { sky: '#f5b86a', far: '#ffd293', hill: '#d68c4a', hill2: '#b56d34', bush: '#7aa848', cloud: '#fff0d0', g: '#a8d858', G: '#5b9030', p: '#dca256', P: '#9c6228', h: '#f5cb82', b: '#d28c46', B: '#8f5422', s: '#c8b28e', S: '#8a7454', H: '#f0e0c0', t: '#4aa860', T: '#226836', l: '#a0e894', c: '#ffd84d', C: '#fff4a8', d: '#c98410', x: '#b87b4a', X: '#6e4525', a: '#5cb8e8', A: '#b8e8ff', v: '#ff5a2c', k: '#2a1a10' },
    water:  { sky: '#1e5fa8', far: '#2b76c8', hill: '#1c4c8a', hill2: '#164072', bush: '#2f8ec8', cloud: '#6eb8f0', g: '#52c8b0', G: '#258a80', p: '#4e8ac0', P: '#2b5688', h: '#86c2e8', b: '#4a8cc8', B: '#285180', s: '#8cb8d8', S: '#4e789e', H: '#d6f0ff', t: '#28a07a', T: '#125c50', l: '#7ae8c8', c: '#ffd84d', C: '#fff4a8', d: '#c98410', x: '#8e7a5a', X: '#52422c', a: '#2f96e0', A: '#a8e4ff', v: '#ff5a2c', k: '#0c1c34' },
    castle: { sky: '#2a203d', far: '#392c50', hill: '#4b3a64', hill2: '#3b2c52', bush: '#5b4678', cloud: '#574568', g: '#b6a4c8', G: '#6e5e84', p: '#6b5f7e', P: '#3d344e', h: '#a494b8', b: '#805c6e', B: '#4c3442', s: '#8d82a3', S: '#524862', H: '#d8cce8', t: '#8e9a3c', T: '#4c5620', l: '#c7d46b', c: '#ffd84d', C: '#fff4a8', d: '#c98410', x: '#a07a5a', X: '#5c4230', a: '#5c8ed8', A: '#b8d8ff', v: '#ff5a2c', k: '#141020' },
    // 双界专用主题：色相 + 纹理/边框双重区分，供色盲高对比使用
    phaseA: { sky: '#f0d9a8', far: '#e8c98a', hill: '#7aa84a', hill2: '#5f8c36', bush: '#4f9a3c', cloud: '#fff2d0', g: '#a8d05a', G: '#4f912c', p: '#c07a38', P: '#7a4418', h: '#e8a468', b: '#c0702c', B: '#703410', s: '#c2b79c', S: '#7c725e', H: '#f6ead0', t: '#2fae4a', T: '#166029', l: '#9cf0a0', c: '#ffd84d', C: '#fff4a8', d: '#b87810', x: '#a86a3c', X: '#5c3418', a: '#4aa8f0', A: '#c2e8ff', v: '#ff6a2c', k: '#251a14' },
    phaseB: { sky: '#2a2350', far: '#3a2f68', hill: '#5a4a8c', hill2: '#463a74', bush: '#6a58a0', cloud: '#b7a8e0', g: '#8c7ec4', G: '#504490', p: '#6a5a9c', P: '#392c60', h: '#a99ad8', b: '#7a60b0', B: '#402c70', s: '#a8a0d0', S: '#645c94', H: '#e0d8ff', t: '#3aa0c0', T: '#1b5a80', l: '#8ce8ff', c: '#ffd84d', C: '#fff4a8', d: '#a88020', x: '#7a6a9c', X: '#3e3260', a: '#5cb0ff', A: '#c0e4ff', v: '#ff6a2c', k: '#14102c' }
  };

  // 只读外观覆盖：激活的皮肤/主题色来自 Meta 的独立账本，不进入任何物理与数值逻辑。
  // 离屏瓦片缓存键必须带上激活主题 id，否则换主题后旧缓存不会失效（与双界主题同一个坑）。
  function activeThemeId() {
    return (global.Meta && global.Meta.enabled()) ? (global.Meta.active().theme || '') : '';
  }
  function themeOf(name) {
    const base = THEMES[name] || THEMES.grass;
    const over = (global.Meta && global.Meta.enabled()) ? global.Meta.themePalette(name) : null;
    return over && Object.keys(over).length ? Object.assign({}, base, over) : base;
  }
  function themeKey(name) { return name + '|' + activeThemeId(); }

  // 16x16 像素瓦片矩阵：'.' 为透明，其余字符查主题调色板
  const ART = {
    groundTop: [
      '..gggggggggggggg', '.ggggggggggggggg', 'ggGggggggggggGgg', 'gGGggggggggggGGg',
      'pppppppppppppppp', 'pphpppppppphpppp', 'ppppPppppppppPpp', 'pppppppppppppppp',
      'pppPppppppphpppp', 'ppppppphppppppPp', 'pppppppppppppppp', 'ppPppppppppPpppp',
      'pppppppppppppppp', 'ppppphpppppppppp', 'ppppppppPppppppp', 'PPPPPPPPPPPPPPPP'
    ],
    ground: [
      'pppppppppppppppp', 'pphpppppppphpppp', 'ppppPppppppppPpp', 'pppppppppppppppp',
      'pppPppppppphpppp', 'ppppppphppppppPp', 'pppppppppppppppp', 'ppPppppppppPpppp',
      'pppppppppppppppp', 'ppppphpppppppppp', 'ppppppppPppppppp', 'pphppppppppphppp',
      'ppppPppppppppppp', 'ppppppppppphppPp', 'pppppppppppppppp', 'PPPPPPPPPPPPPPPP'
    ],
    stone: [
      'HHHHHHHHHHHHHHHH', 'HssssssssssssssS', 'HssssssssssssssS', 'HssssssssssssssS',
      'HssssssssssssssS', 'HssssssssssssssS', 'HssssssssssssssS', 'HssssssssssssssS',
      'HssssssssssssssS', 'HssssssssssssssS', 'HssssssssssssssS', 'HssssssssssssssS',
      'HssssssssssssssS', 'HssssssssssssssS', 'HssssssssssssssS', 'SSSSSSSSSSSSSSSS'
    ],
    brick: [
      'hhhhhhhhhhhhhhhh', 'bbbbbbbbbbbbbbbb', 'bbbbbbbbbbbbbbbb', 'BBBBBBBBBBBBBBBB',
      'hhbbbbbbbhhbbbbb', 'bbbbbbbbbbbbbbbb', 'bbbbbbbbbbbbbbbb', 'BBBBBBBBBBBBBBBB',
      'bbbbbhhbbbbbbbbb', 'bbbbbbbbbbbbbbbb', 'bbbbbbbbbbbbbbbb', 'BBBBBBBBBBBBBBBB',
      'hhbbbbbbbbbhhbbb', 'bbbbbbbbbbbbbbbb', 'bbbbbbbbbbbbbbbb', 'BBBBBBBBBBBBBBBB'
    ],
    question: [
      'kcccccccccccccck', 'kcCCcckcccccCCck', 'kcCCcckcccccCCck', 'kcccccccccccccck',
      'kccc..cccc..ccck', 'kcc..cccccc..cck', 'kcccccc..cccccck', 'kccccc..ccccccck',
      'kcccc..cccccccck', 'kccc..ccccccccck', 'kcccccccccccccck', 'kccc..ccccccccck',
      'kccc..ccccccccck', 'kcccccccccccccck', 'kdccccccccccccdk', 'kkkkkkkkkkkkkkkk'
    ],
    used: [
      'kppppppppppppppk', 'kpPppppppppppPpk', 'kppppppppppppppk', 'kppppppppppppppk',
      'kppppppppppppppk', 'kppppppppppppppk', 'kppppppppppppppk', 'kppppppppppppppk',
      'kppppppppppppppk', 'kppppppppppppppk', 'kppppppppppppppk', 'kppppppppppppppk',
      'kppppppppppppppk', 'kppppppppppppppk', 'kppppppppppppppk', 'kkkkkkkkkkkkkkkk'
    ],
    fire: [
      'kooooooooooooook', 'kooCCoooccooCCok', 'kooCCoorrooCCook', 'kkooooorrrrooook',
      'koooorrCCrrooook', 'kkooorrCCrrooook', 'kkooorrrrrrooook', 'kkooooorrrrooook',
      'kkoooooogooooook', 'kkoooogvvvgooook', 'kkoooogvvvggoook', 'kkoooogvvvgooook',
      'kkoooooogooooook', 'kooooooooooooook', 'kodoooooooooodok', 'kkkkkkkkkkkkkkkk'
    ],
    mushroom: [
      'krrrrrrrrrrrrrrk', 'krCCrrrrrrrrCCrk', 'krCCrrrrrrrrCCrk', 'krrrrrrrrrrrrrrk',
      'krrCCrrrrrrCCrrk', 'krrCCrrrrrrCCrrk', 'krrrrrrrrrrrrrrk', 'kssssssssssssssk',
      'kssksssssskssssk', 'kssksssssskssssk', 'kssssssssssssssk', 'kssssssssssssssk',
      'kssssssssssssssk', 'kssssssssssssssk', 'kssssssssssssssk', 'kkkkkkkkkkkkkkkk'
    ],
    star: [
      'kcccccccccccccck', 'kcCCcckcccccCCck', 'kcCCcckcccccCCck', 'kcccccccccccccck',
      'kccccckkkkccccck', 'kcccckCCCCkcccck', 'kccckCCkkCCkccck', 'kcccCCk..kCCccck',
      'kcccckCCCCkcccck', 'kccccckkkkccccck', 'kccccckkkkccccck', 'kccc..k..k..ccck',
      'kcc..k....k..cck', 'kc..........ccck', 'kcccccccccccccck', 'kkkkkkkkkkkkkkkk'
    ],
    oneup: [
      'kvvvvvvvvvvvvvvk', 'kvCCvvkkvvvvCCvk', 'kvCCvvkkvvvvCCvk', 'kvvvvvkkvvvvvvvk',
      'kvvvkkkvvvvvvvvk', 'kvvvkvvkkkkvvvvk', 'kvvvkkkvvvvvvvvk', 'kvvvvvvvvvvvvvvk',
      'kvvvvvvvvvvvvvvk', 'kvvvvvvvvvvvvvvk', 'kvvvvvvvvvvvvvvk', 'kvvvvvvvvvvvvvvk',
      'kvvvvvvvvvvvvvvk', 'kvvvvvvvvvvvvvvk', 'kdvvvvvvvvvvvvdk', 'kkkkkkkkkkkkkkkk'
    ],
    coinBrick: [
      'hhhhhhhhhhhhhhhh', 'bbbbccccccbbbbbb', 'bbbcCCCCCCcbbbbb', 'bbbcCCddCCcbbbbb',
      'BBBBcCddCcBBBBBB', 'bbbbcCCCCcbbbbbb', 'bbbbccccccbbbbbb', 'BBBBBBBBBBBBBBBB',
      'bbbbbbccccccbbbb', 'bbbbbcCCCCCcbbbb', 'bbbbbcCCddCcbbbb', 'BBBBBBcCCCcBBBBB',
      'bbbbbbcCCCCcbbbb', 'bbbbbbccccccbbbb', 'bbbbbbbbbbbbbbbb', 'BBBBBBBBBBBBBBBB'
    ],
    pipeTL: [
      '..kkkkkkkkkkkkkk', '..kllllllllllllk', '..klltttttttttlk', '..klltttttttttlk',
      '..klltttttttttlk', '..klltttttttttlk', '..kkkkkkkkkkkkkk', '...klltttttttttk',
      '...klltttttttttk', '...klltttttttttk', '...klltttttttttk', '...klltttttttttk',
      '...klltttttttttk', '...klltttttttttk', '...klltttttttttk', '...kkkkkkkkkkkkk'
    ],
    pipeTR: [
      'kkkkkkkkkkkkkk..', 'kllllllllllllk..', 'klllltttttttlk..', 'klllltttttttlk..',
      'klllltttttttlk..', 'klllltttttttlk..', 'kkkkkkkkkkkkkk..', 'ktttttttttttlk..',
      'ktttttttttttlk..', 'ktttttttttttlk..', 'ktttttttttttlk..', 'ktttttttttttlk..',
      'ktttttttttttlk..', 'ktttttttttttlk..', 'ktttttttttttlk..', 'kkkkkkkkkkkkk...'
    ],
    pipeBL: [
      '...klltttttttttk', '...klltttttttttk', '...klltttttttttk', '...klltttttttttk',
      '...klltttttttttk', '...klltttttttttk', '...klltttttttttk', '...klltttttttttk',
      '...klltttttttttk', '...klltttttttttk', '...klltttttttttk', '...klltttttttttk',
      '...klltttttttttk', '...klltttttttttk', '...klltttttttttk', '...kkkkkkkkkkkkk'
    ],
    pipeBR: [
      'ktttttttttttlk..', 'ktttttttttttlk..', 'ktttttttttttlk..', 'ktttttttttttlk..',
      'ktttttttttttlk..', 'ktttttttttttlk..', 'ktttttttttttlk..', 'ktttttttttttlk..',
      'ktttttttttttlk..', 'ktttttttttttlk..', 'ktttttttttttlk..', 'ktttttttttttlk..',
      'ktttttttttttlk..', 'ktttttttttttlk..', 'ktttttttttttlk..', 'kkkkkkkkkkkkk...'
    ],
    crumble: [
      'xxxxxxxxxxxxxxxx', 'xXxxxXxxxxXxxxXx', 'hhhhhhhhhhhhhhhh', 'xxxxxxxxxxxxxxxx',
      'xXxxxxXxxxxXxxxX', 'xxxxxxxxxxxxxxxx', 'XXXXXXXXXXXXXXXX', '................',
      '................', '................', '................', '................',
      '................', '................', '................', '................'
    ],
    spring: [
      '..rrrrrrrrrrrr..', '.rCCCCCCCCCCCCr.', '.rccccccccccccr.', '..rrrrrrrrrrrr..',
      '....k......k....', '...kk......kk...', '..k..k....k..k..', '.k....k..k....k.',
      '..k..k....k..k..', '...kk......kk...', '....k......k....', '..ssssssssssss..',
      '.ssssssssssssss.', '.ssSSSSSSSSSSss.', '.ssssssssssssss.', '..SSSSSSSSSSSS..'
    ],
    beltR: [
      'kkkkkkkkkkkkkkkk', 'kssssssssssssssk', 'kSksSksSksSksSsk', 'kssssssssssssssk',
      'kssskkkssskkkssk', 'ksss..ksss..kssk', 'kssskkkssskkkssk', 'kssssssssssssssk',
      'kSksSksSksSksSsk', 'kssssssssssssssk', 'kssskkkssskkkssk', 'ksss..ksss..kssk',
      'kssskkkssskkkssk', 'kssssssssssssssk', 'kSksSksSksSksSsk', 'kkkkkkkkkkkkkkkk'
    ],
    beltL: [
      'kkkkkkkkkkkkkkkk', 'kssssssssssssssk', 'kskSskSskSskSskk', 'kssssssssssssssk',
      'ksskkkssskkksssk', 'ksk..sssk..ssssk', 'ksskkkssskkksssk', 'kssssssssssssssk',
      'kskSskSskSskSskk', 'kssssssssssssssk', 'ksskkkssskkksssk', 'ksk..sssk..ssssk',
      'ksskkkssskkksssk', 'kssssssssssssssk', 'kskSskSskSskSskk', 'kkkkkkkkkkkkkkkk'
    ],
    door: [
      'kkkkkkkkkkkkkkkk', 'kbbbbbbbbbbbbbbk', 'kbbbbbbbbbbbbbbk', 'kbbbbbbbbbbbbbbk',
      'kbbbbbbccccbbbbk', 'kbbbbbcc..ccbbbk', 'kbbbbbcc..ccbbbk', 'kbbbbbbccccbbbbk',
      'kbbbbbbbbbbbbbbk', 'kbbbbbbbbbbbbbbk', 'kbbbbbbbbbbbbbbk', 'kbbbbbbccccbbbbk',
      'kbbbbbcc..ccbbbk', 'kbbbbbcc..ccbbbk', 'kbbbbbbbbbbbbbbk', 'kkkkkkkkkkkkkkkk'
    ],
    coin0: [
      '................', '................', '.....kkkkkk.....', '...kkCCCCCCkk...',
      '..kCCccccccCCk..', '..kCCddddddCCk..', '..kCCddddddCCk..',
      '..kCCddddddCCk..', '..kCCddddddCCk..',
      '..kCCddddddCCk..', '..kCCccccccCCk..', '...kkCCCCCCkk...',
      '.....kkkkkk.....', '................', '................', '................'
    ],
    coin1: [
      '................', '................', '......kkkk......', '....kkCCCCkk....',
      '...kCCccccCCk...', '...kCddddddCk...', '...kCddddddCk...', '...kCddddddCk...',
      '...kCddddddCk...', '...kCddddddCk...', '...kCCccccCCk...', '....kkCCCCkk....',
      '......kkkk......', '................', '................', '................'
    ],
    coin2: [
      '................', '................', '.......kk.......', '......kCCk......',
      '......kCcCk.....', '......kCdCk.....', '......kCdCk.....', '......kCdCk.....',
      '......kCdCk.....', '......kCdCk.....', '......kCcCk.....', '......kCCk......',
      '.......kk.......', '................', '................', '................'
    ]
  };
  ART.coin3 = ART.coin1;

  const CHAR_PALETTE = {
    lulu:   { r: '#e8443c', R: '#a8241c', s: '#ffd49b', S: '#d99c6b', b: '#3b6be0', B: '#22459a', y: '#ffd84d', n: '#6b3b1e', k: '#1a1520', w: '#ffffff', o: '#101828' },
    lumei:  { r: '#ff6fa8', R: '#c43c78', s: '#ffd9b0', S: '#d9a17e', b: '#8c4fd6', B: '#5d2f9e', y: '#ffd84d', n: '#6b3b1e', k: '#2a1830', w: '#ffffff', o: '#101828' },
    niuniu: { r: '#e8443c', R: '#a8241c', s: '#fff7e8', S: '#dccbb0', b: '#f0b23c', B: '#b87d24', y: '#ffd84d', n: '#5b4636', k: '#241c18', w: '#ffffff', o: '#101828' }
  };

  // 角色 12x14 / 12x24 像素矩阵（头身 + 3 组腿帧）
  const CHAR_ART = {
    lulu: {
      small: {
        body: [
          '....rrrr....', '...rrrrrr...', '...rwwrr....', '..ssssssss..',
          '..skssksss..', '..ssssssss..', '...sSSSSs...', '..rrbbbbbr..',
          '.ssbbyybbs..', '.ssbbbbbbss.', '...bbbbbb...'
        ],
        legs: [
          ['...nn..nn...', '..nnn..nnn..', '..nnn..nnn..'],
          ['..nn...nn...', '..nnn..nnn..', '.nnn....nnn.'],
          ['.nnn....nnn.', '..nn...nn...', '..nnn..nnn..']
        ]
      },
      big: {
        body: [
          '....rrrrrr..', '...rrrrrrrr.', '...rwwrrrr..', '..sssssssss.',
          '..sksskssss.', '..sksskssss.', '..ssssssss..', '...sSSSSs...',
          '...sSSSSs...', '..rrbbbbbbr.', '.ssbbyybbbs.', '.ssbbyybbbs.',
          '.ssbbbbbbss.', '.ssbbbbbbss.', '..sbbbbbbbs.', '..sbbbbbbbs.',
          '...bbbbbb...', '...bbbbbb...'
        ],
        legs: [
          ['...nn..nn...', '...nn..nn...', '...nn..nn...', '..nnn..nnn..', '..nnn..nnn..', '..nnn..nnn..'],
          ['..nn...nn...', '..nn...nn...', '.nnn....nnn.', '.nnn....nnn.', '..nn...nn...', '..nn...nn...'],
          ['.nnn....nnn.', '.nnn....nnn.', '..nn...nn...', '..nn...nn...', '...nn..nn...', '..nnn..nnn..']
        ]
      }
    },
    lumei: {
      small: {
        body: [
          '....rrrr....', '...rrrrrr..r', '...rwwrr..rr', '..ssssssss..',
          '..skssksss..', '..ssssssss..', '...sSSSSs...', '..rrbbbbbr..',
          '.ssbbryybbs.', '.ssbbbbbbss.', '...bbbbbb...'
        ],
        legs: [
          ['...nn..nn...', '..nnn..nnn..', '..nnn..nnn..'],
          ['..nn...nn...', '..nnn..nnn..', '.nnn....nnn.'],
          ['.nnn....nnn.', '..nn...nn...', '..nnn..nnn..']
        ]
      },
      big: {
        body: [
          '....rrrrrr..', '...rrrrrrrr.', '...rwwrrrr.r', '..ssssssssrr',
          '..sksskssss.', '..sksskssss.', '..ssssssss..', '...sSSSSs...',
          '...sSSSSs...', '..rrbbbbbbr.', '.ssbbrrybbs.', '.ssbbryybbs.',
          '.ssbbbbbbss.', '.ssbbbbbbss.', '..sbbbbbbbs.', '..sbbbbbbbs.',
          '...bbbbbb...', '...bbbbbb...'
        ],
        legs: [
          ['...nn..nn...', '...nn..nn...', '...nn..nn...', '..nnn..nnn..', '..nnn..nnn..', '..nnn..nnn..'],
          ['..nn...nn...', '..nn...nn...', '.nnn....nnn.', '.nnn....nnn.', '..nn...nn...', '..nn...nn...'],
          ['.nnn....nnn.', '.nnn....nnn.', '..nn...nn...', '..nn...nn...', '...nn..nn...', '..nnn..nnn..']
        ]
      }
    },
    niuniu: {
      small: {
        body: [
          '..ss....ss..', '..ss....ss..', '..ssssssss..', '..skssksss..',
          '..snssssns..', '..sssooss...', '..rrrrrrrr..', '.ssssssssss.',
          '.ssnsssssns.', '.ssssssssss.', '...ssssss...'
        ],
        legs: [
          ['...nn..nn...', '..nnn..nnn..', '..nnn..nnn..'],
          ['..nn...nn...', '..nnn..nnn..', '.nnn....nnn.'],
          ['.nnn....nnn.', '..nn...nn...', '..nnn..nnn..']
        ]
      },
      big: {
        body: [
          '.sss....sss.', '.sss....sss.', '..ss....ss..', '..ssssssss..',
          '..sksskssss.', '..snssssnss.', '..sssoosss..', '..rrrrrrrr..',
          '.ssssssssss.', '.ssnssssnss.', '.ssssssssss.', '.ssssssssss.',
          '.ssnssssnss.', '.ssssssssss.', '..ssssssss..', '..ssssssss..',
          '...ssssss...', '...ssssss...'
        ],
        legs: [
          ['...nn..nn...', '...nn..nn...', '...nn..nn...', '..nnn..nnn..', '..nnn..nnn..', '..nnn..nnn..'],
          ['..nn...nn...', '..nn...nn...', '.nnn....nnn.', '.nnn....nnn.', '..nn...nn...', '..nn...nn...'],
          ['.nnn....nnn.', '.nnn....nnn.', '..nn...nn...', '..nn...nn...', '...nn..nn...', '..nnn..nnn..']
        ]
      }
    }
  };

  const ENEMY_ART = {
    walker: [
      '....nnnn....', '..nnnnnnnn..', '.nnnnnnnnnn.', '.nnwwnnwwnn.',
      '.nnwknnwknn.', '.nnnnnnnnnn.', '..nnssssnn..', '.nnnnnnnnnn.',
      'nnnnnnnnnnnn', 'nnnnnnnnnnnn', '.nnn....nnn.', '.nn......nn.'
    ],
    turtle: [
      '....ssss....', '...ssksskk..', '...sssssss..', '...ssssss...',
      '..vvvvvvvv..', '.vvVVvvVVvv.', '.vvvvvvvvvv.', '.ssvvvvvvss.',
      '..vvvvvvvv..', '..ss....ss..', '.sss....sss.', '............'
    ],
    spiky: [
      '...k.kk.k...', '..k.kkkk.k..', '.kkkkkkkkkk.', '.vvvvvvvvvv.',
      '.vVvvvvvvVv.', '.vvkvvkvvvv.', '.vvvvvvvvvv.', '.vvvvvvvvvv.',
      '.ss......ss.', '.ss......ss.', 'nn........nn', '............'
    ],
    mushroom: [
      '.rrrrrrrrrr.', 'rrCCrrrrCCrr', 'rrCCrrrrCCrr', 'rrrrrrrrrrrr',
      'rrCCrrrrCCrr', '.rrrrrrrrrr.', '..ssssssss..', '..ssksskss..',
      '..ssssssss..', '..ssssssss..', '...ssssss...', '............'
    ],
    fireFlower: [
      '....oooo....', '..ooCCCCoo..', '.oCCooooCCo.', '.oCooooooCo.',
      'oCCooKKooCCo', 'oCCooKKooCCo', '.oCooooooCo.', '.oCCooooCCo.',
      '..ooCCCCoo..', '....oooo....', '....vvvv....', '...vvvvvv...',
      '.....vv.....', '....vvvv....'
    ],
    star: [
      '....yyyy....', '....yyyy....', '...yyyyyy...', 'yyyyyyyyyyyy',
      '.yyyyyyyyyy.', '..yyykkyyy..', '..yyyyyyyy..', '...yyyyyy...',
      '...yyyyyy...', '..yyy..yyy..', '.yy......yy.', '............'
    ],
    ghost: [
      '..wwwwwwww..', '.wwwwwwwwww.', 'wwwwwwwwwwww', 'wwkwwwwkwwww',
      'wwkwwwwkwwww', 'wwwwwwwwwwww', 'wwwwwwwwwwww', 'wwwwwwwwwwww',
      'wwwwwwwwwwww', 'wwwwwwwwwwww', 'w.ww.w.ww.w.', '.w..w..w..w.'
    ]
  };

  function rect(ctx, x, y, w, h, color) {
    ctx.fillStyle = color;
    ctx.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
  }

  function drawArt(ctx, art, palette, x, y, scale, flipX) {
    scale = scale || 1;
    for (let r = 0; r < art.length; r++) {
      const row = art[r];
      for (let c = 0; c < row.length; c++) {
        const ch = row[c];
        if (ch === '.') continue;
        const col = palette[ch];
        if (!col) continue;
        const px = flipX ? (row.length - 1 - c) : c;
        rect(ctx, x + px * scale, y + r * scale, scale, scale, col);
      }
    }
  }

  // 预渲染瓦片到离屏画布，保证移动端每帧只做 drawImage。
  // 主题解析（调色板 + 瓦片集）每帧只做一次：此前每块瓦片都调用 themeOf/themeKey，
  // 会走 Meta.store() 读盘 600+ 次/帧，是「不丝滑」的主因。
  const tileCache = {};
  const themeResolved = {};
  function resolveTheme(name) {
    const key = themeKey(name);
    const hit = themeResolved[name];
    if (hit && hit.key === key) return hit;
    const pal = themeOf(name);
    const tc = tileCache[key] || (tileCache[key] = {});
    const res = { name, key, pal, tc };
    themeResolved[name] = res;
    return res;
  }
  function blitTile(ctx, res, key, x, y) {
    let cv = res.tc[key];
    if (!cv) {
      const art = ART[key];
      if (!art) return;
      if (typeof document === 'undefined') { drawArt(ctx, art, res.pal, x, y, 1, false); return; }
      cv = document.createElement('canvas');
      cv.width = 16; cv.height = 16;
      drawArt(cv.getContext('2d'), art, res.pal, 0, 0, 1, false);
      res.tc[key] = cv;
    }
    ctx.drawImage(cv, Math.round(x), Math.round(y));
  }

  function drawBackground(ctx, theme, cam, frame, low) {
    const name = theme === 'water' ? 'water' : theme;
    const p = resolveTheme(name).pal;
    rect(ctx, 0, 0, E.WIDTH, E.HEIGHT, p.sky);
    if (name === 'water') {
      rect(ctx, 0, 80, E.WIDTH, E.HEIGHT - 80, 'rgba(20,80,160,.35)');
      for (let i = 0; i < (low ? 7 : 14); i++) {
        const bx = ((i * 47 - cam * 0.35) % (E.WIDTH + 40) + E.WIDTH + 40) % (E.WIDTH + 40) - 20;
        const by = ((i * 31 - frame * 0.5) % E.HEIGHT + E.HEIGHT) % E.HEIGHT;
        rect(ctx, bx, by, 3, 3, 'rgba(190,235,255,.45)');
      }
    } else {
      // 云
      const cOff = (cam * 0.22) % 160;
      for (let i = -1; i < (low ? 3 : 5); i++) {
        const x = Math.round(i * 160 - cOff + 30);
        const y = 34 + ((i * 37) % 45);
        rect(ctx, x, y, 28, 8, p.cloud);
        rect(ctx, x + 6, y - 5, 16, 6, p.cloud);
        rect(ctx, x + 46, y + 18, 22, 7, p.cloud);
      }
      // 远山
      const hOff = (cam * 0.45) % 128;
      for (let i = -1; i < (low ? 4 : 6); i++) {
        const x = Math.round(i * 128 - hOff);
        rect(ctx, x + 20, 198, 88, 74, p.hill);
        rect(ctx, x + 36, 182, 56, 20, p.hill);
        rect(ctx, x + 52, 170, 24, 16, p.hill);
        rect(ctx, x + 86, 208, 62, 64, p.hill2);
      }
      // 灌木（草原/天空/沙漠）
      if (name === 'grass' || name === 'sky' || name === 'desert') {
        const bOff = (cam * 0.7) % 96;
        for (let i = -1; i < (low ? 5 : 8); i++) {
          const x = Math.round(i * 96 - bOff + 20);
          rect(ctx, x, 224, 32, 16, p.bush);
          rect(ctx, x + 6, 216, 20, 10, p.bush);
          rect(ctx, x + 12, 210, 8, 8, p.bush);
          rect(ctx, x + 8, 220, 4, 4, p.g);
        }
      }
      // 城堡垛口
      if (name === 'castle') {
        const kOff = (cam * 0.55) % 64;
        for (let i = -1; i < (low ? 6 : 10); i++) {
          const x = Math.round(i * 64 - kOff);
          rect(ctx, x, 164, 14, 108, p.hill2);
          rect(ctx, x - 3, 158, 20, 8, p.hill);
        }
      }
    }
  }

  // 非激活层：预渲染一张半透明轮廓瓦片，逐格只做一次 drawImage，不重绘整张瓦片
  const ghostCache = {};
  function getGhostCanvas(seeB, high) {
    if (typeof document === 'undefined') return null;
    const key = (seeB ? 'B' : 'A') + '|' + (high ? 'hi' : 'lo');
    if (ghostCache[key]) return ghostCache[key];
    const cv = document.createElement('canvas');
    cv.width = T; cv.height = T;
    const c = cv.getContext('2d');
    c.globalAlpha = high ? Math.min(0.75, GHOST_ALPHA + 0.35) : GHOST_ALPHA;
    c.strokeStyle = seeB ? '#c9b4ff' : '#ffe6a0';
    c.lineWidth = high ? 2 : 1;
    if (seeB) c.setLineDash([2, 2]);
    c.strokeRect(0.5, 0.5, T - 1, T - 1);
    c.setLineDash([]);
    // 高对比时轮廓内固定带界别纹理：A 界横线，B 界斜线（不依赖色相）
    if (high) {
      c.beginPath();
      if (seeB) { c.moveTo(3, T - 3); c.lineTo(T - 3, 3); }
      else { c.moveTo(3, T / 2); c.lineTo(T - 3, T / 2); }
      c.stroke();
    }
    ghostCache[key] = cv;
    return cv;
  }
  function drawGhostTile(ctx, tile, c, r, world, cam) {
    if (tile === '.' || (!E.SOLID.has(tile) && !E.HAZARD.has(tile))) return;
    const x = Math.round(c * T - cam), y = r * T;
    if (x + T < -4 || x > E.WIDTH + 4) return;
    const cv = getGhostCanvas(world.realm === 'A', !!world.accColorBlind);
    if (cv) { ctx.drawImage(cv, x, y); return; }
    // 无离屏画布的环境退化为单次描边，仍然不重绘瓦片
    ctx.save();
    ctx.globalAlpha = GHOST_ALPHA;
    ctx.strokeStyle = world.realm === 'A' ? '#c9b4ff' : '#ffe6a0';
    ctx.lineWidth = 1;
    ctx.strokeRect(x + 0.5, y + 0.5, T - 1, T - 1);
    ctx.restore();
  }

  // 色相之外的纹理/边框区分：A 界实线横线，B 界亮青斜线
  function drawRealmMark(ctx, res, world, tile, x, y) {
    if ((res.name !== 'phaseA' && res.name !== 'phaseB') || !E.SOLID.has(tile)) return;
    // 降级时省略额外描边；色盲高对比的界别纹理/边框必须保留
    if (world.lowFx && !world.accColorBlind) return;
    const b = world.realm === 'B';
    const high = !!world.accColorBlind;
    ctx.save();
    ctx.globalAlpha = global.Accessibility
      ? global.Accessibility.markAlpha({ colorBlind: high }) : 0.55;
    ctx.strokeStyle = b ? '#8cf0ff' : '#ffe9a0';
    ctx.lineWidth = high ? 2 : 1;
    ctx.strokeRect(x + 0.5, y + 0.5, T - 1, T - 1);
    // 色盲高对比下纹理即使降级也必须保留；普通模式降级才省略这笔画
    if (high || !world.lowFx) {
      ctx.beginPath();
      if (b) { ctx.moveTo(x + 2, y + T - 2); ctx.lineTo(x + T - 2, y + 2); }
      else { ctx.moveTo(x + 2, y + T / 2); ctx.lineTo(x + T - 2, y + T / 2); }
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawTile(ctx, tile, c, r, world, res, cam) {
    const x = Math.round(c * T - cam), y = r * T;
    if (x + T < -4 || x > E.WIDTH + 4) return;
    let bumpY = 0;
    for (const b of world.bumps) {
      if (b.col === c && b.row === r) bumpY = -Math.sin((b.t / 10) * Math.PI) * 5;
    }
    const by = y + bumpY;
    const p = res.pal;

    switch (tile) {
      case '#': blitTile(ctx, res, world.map.get(c, r - 1) === '#' ? 'ground' : 'groundTop', x, y); break;
      case 'S': blitTile(ctx, res, 'stone', x, by); break;
      case 'B': blitTile(ctx, res, 'brick', x, by); break;
      case 'O': blitTile(ctx, res, 'coinBrick', x, by); break;
      case '?': blitTile(ctx, res, 'question', x, by); break;
      case 'm': blitTile(ctx, res, 'mushroom', x, by); break;
      case 'f': blitTile(ctx, res, 'fire', x, by); break;
      case 's': blitTile(ctx, res, 'star', x, by); break;
      case '1': blitTile(ctx, res, 'oneup', x, by); break;
      case 'U': blitTile(ctx, res, 'used', x, by); break;
      case 'T': blitTile(ctx, res, 'pipeTL', x, y); break;
      case 't': blitTile(ctx, res, 'pipeTR', x, y); break;
      case 'P': blitTile(ctx, res, 'pipeBL', x, y); break;
      case 'p': blitTile(ctx, res, 'pipeBR', x, y); break;
      case 'X': {
        const cr = world.crumbles.get(c + ',' + r);
        const shake = cr ? Math.sin(world.frame * 0.9) * 1.5 : 0;
        blitTile(ctx, res, 'crumble', x + shake, y);
        break;
      }
      case '^': blitTile(ctx, res, 'spring', x, y); break;
      case '>': blitTile(ctx, res, 'beltR', x, y); break;
      case '<': blitTile(ctx, res, 'beltL', x, y); break;
      case 'D': blitTile(ctx, res, 'door', x, y); break;
      case '~': {
        const wave = Math.sin(world.frame * 0.12 + c) * 2;
        rect(ctx, x, y + 4 + wave, T, T, p.v);
        rect(ctx, x + 2, y + 4 + wave, 5, 2, '#ffd08a');
        rect(ctx, x + 9, y + 8 + wave, 3, 2, '#ffb060');
        break;
      }
      case '!': {
        // 尖刺：B 界同格会变成平台，A 界这里只是危险轮廓
        rect(ctx, x, y + 12, T, 4, p.k);
        ctx.fillStyle = p.v;
        for (let i = 0; i < 3; i++) {
          ctx.beginPath();
          ctx.moveTo(x + i * 5 + 1, y + 13);
          ctx.lineTo(x + i * 5 + 3.5, y + 3);
          ctx.lineTo(x + i * 5 + 6, y + 13);
          ctx.closePath();
          ctx.fill();
        }
        break;
      }
      case 'W': {
        const wave = Math.sin(world.frame * 0.05 + c * 0.6) * 1.5;
        rect(ctx, x, y + wave, T, T, 'rgba(47,150,224,.42)');
        rect(ctx, x + 2, y + 3 + wave, 6, 1, p.A);
        break;
      }
      case 'C': {
        const f = Math.floor(world.frame / 8 + c * 0.3) % 4;
        blitTile(ctx, res, 'coin' + f, x, y);
        break;
      }
      case 'Y': {
        rect(ctx, x + 4, y + 2, 8, 8, '#ffd84d');
        rect(ctx, x + 6, y + 8, 4, 3, '#c98410');
        rect(ctx, x + 6, y + 11, 4, 2, '#ffd84d');
        rect(ctx, x + 6, y + 4, 2, 2, '#fff4a8');
        break;
      }
      case 'H': {
        const cp = world.checkpoints.find((k) => k.col === c);
        rect(ctx, x + 7, y, 2, T, '#dfe6f5');
        rect(ctx, x + 9, y + 2, 7, 5, cp && cp.active ? '#45e07a' : '#e85656');
        rect(ctx, x + 5, y + 14, 6, 2, '#8a94ad');
        break;
      }
      case 'F': {
        const groundY = (world.def.rows - 2) * T;
        rect(ctx, x + 7, y, 3, groundY - y, '#e8eefc');
        rect(ctx, x + 5, y - 4, 7, 5, '#ffd84d');
        const fy = y + 8 + world.flagProgress * 100;
        const wave = Math.sin(world.frame * 0.15) * 1.5;
        ctx.fillStyle = '#4be07a';
        ctx.beginPath();
        ctx.moveTo(x + 10, fy);
        ctx.lineTo(x - 10 + wave, fy + 7);
        ctx.lineTo(x + 10, fy + 15);
        ctx.closePath();
        ctx.fill();
        rect(ctx, x + 2, groundY - 4, 13, 4, '#8c6a4a');
        break;
      }
      default: break;
    }
    drawRealmMark(ctx, res, world, tile, x, y);
  }

  // 精灵缓存：把逐像素 fillRect 换成一次 drawImage，键含角色/形态/姿势/朝向/皮肤签名
  const spriteCache = {};
  function spriteOf(key, art, pal, flip) {
    if (typeof document === 'undefined') return null;
    let cv = spriteCache[key];
    if (cv) return cv;
    let w = 0;
    for (const row of art) if (row.length > w) w = row.length;
    cv = document.createElement('canvas');
    cv.width = w; cv.height = art.length;
    drawArt(cv.getContext('2d'), art, pal, 0, 0, 1, flip);
    spriteCache[key] = cv;
    return cv;
  }

  // 皮肤签名：只含当前激活皮肤调色板，换肤后键变化自动失效
  function skinSignature() {
    if (!(global.Meta && global.Meta.enabled())) return '';
    const s = global.Meta.skinPalette();
    if (!s || !Object.keys(s).length) return '';
    return JSON.stringify(s);
  }

  function drawCharacter(ctx, id, x, y, w, h, facing, frame, big, opts) {
    opts = opts || {};
    const artSet = CHAR_ART[id] || CHAR_ART.lulu;
    const set = big ? artSet.big : artSet.small;
    let pose = 0;
    if (opts.jump) pose = 2;
    else if (opts.skid) pose = 1;
    else if (frame > 0) pose = 1 + (Math.floor(frame / 3) % 2);
    const flip = facing < 0;
    const key = 'c|' + id + '|' + (big ? 'b' : 's') + '|' + pose + '|' + (flip ? 'L' : 'R') + '|' + skinSignature();
    let cv = spriteCache[key];
    let rows = null;
    let pal = null;
    if (!cv) {
      const base = CHAR_PALETTE[id] || CHAR_PALETTE.lulu;
      const skin = (global.Meta && global.Meta.enabled()) ? global.Meta.skinPalette() : null;
      pal = skin && Object.keys(skin).length ? Object.assign({}, base, skin) : base;
      rows = set.body.concat(set.legs[Math.min(pose, 2)]);
      cv = spriteOf(key, rows, pal, flip);
    }
    if (cv) { ctx.drawImage(cv, Math.round(x), Math.round(y)); return; }
    // 无离屏画布环境：回退逐像素绘制
    ctx.save();
    ctx.translate(Math.round(x + (flip ? w : 0)), Math.round(y));
    ctx.scale(flip ? -1 : 1, 1);
    drawArt(ctx, rows, pal, 0, 0, 1, false);
    ctx.restore();
  }

  function drawPortrait(canvas, id) {
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    canvas.width = 48; canvas.height = 48;
    ctx.imageSmoothingEnabled = false;
    rect(ctx, 0, 0, 48, 48, '#2a345e');
    rect(ctx, 0, 40, 48, 8, '#7ad15a');
    ctx.save();
    ctx.translate(6, 2);
    ctx.scale(2.6, 2.6);
    drawCharacter(ctx, id, 0, 0, 12, 24, 1, 0, true, { noLegs: true });
    ctx.restore();
  }

  const ENEMY_PAL = { r: '#e8443c', R: '#a8241c', s: '#f5d78c', k: '#1a1520', w: '#ffffff', v: '#38a852', V: '#a8e878', n: '#8a4f2b', o: '#ffd84d', y: '#ffd84d' };
  const POWER_PAL = { r: '#e8443c', s: '#ffdcb0', k: '#1a1520', o: '#f08a24', C: '#fff4a8', v: '#4be07a', y: '#ffd84d', K: '#1a1520' };
  const POWER_PAL_1UP = Object.assign({}, POWER_PAL, { r: '#4be07a', s: '#e8f8ec' });

  // 敌人/道具精灵：同一帧里同类多只只做一次离屏绘制
  function blitSprite(ctx, key, art, pal, flip, x, y) {
    const cv = spriteOf(key, art, pal, flip);
    if (cv) { ctx.drawImage(cv, x, y); return; }
    drawArt(ctx, art, pal, x, y, 1, flip);
  }

  function drawEnemy(ctx, e, cam, frame) {
    const x = Math.round(e.x - cam), y = Math.round(e.y);
    if (x + 30 < 0 || x > E.WIDTH + 30) return;
    if (e.type === 'snapper') {
      rect(ctx, x + 3, y + 3, 8, 12, '#d83c4c');
      rect(ctx, x + 1, y + 6, 3, 4, '#ffffff');
      rect(ctx, x + 10, y + 6, 3, 4, '#ffffff');
      rect(ctx, x + 4, y + 8, 2, 2, '#222');
      rect(ctx, x + 8, y + 8, 2, 2, '#222');
      rect(ctx, x + 3, y, 3, 4, '#5ad06a');
      rect(ctx, x + 8, y + 1, 3, 3, '#5ad06a');
      return;
    }
    if (e.type === 'cannon') {
      rect(ctx, x, y + 2, 14, 14, '#5b6478');
      rect(ctx, x + 1, y + 3, 12, 3, '#9aa4bc');
      rect(ctx, x + (e.facing < 0 ? 0 : 9), y + 6, 5, 5, '#222633');
      rect(ctx, x + 3, y + 9, 3, 3, '#ffd84d');
      return;
    }
    if (e.type === 'ghost') {
      blitSprite(ctx, 'e|ghost|' + (e.facing < 0 ? 'L' : 'R'), ENEMY_ART.ghost, ENEMY_PAL, e.facing < 0, x, y);
      return;
    }
    if (e.state === 'squashed') {
      rect(ctx, x, y + 9, e.w, 5, '#8a4f2b');
      return;
    }
    if (e.type === 'turtle') {
      if (e.state === 'shell' || e.state === 'sliding') {
        rect(ctx, x, y + 3, 12, 11, '#38a852');
        rect(ctx, x + 2, y + 4, 8, 4, '#a8e878');
        rect(ctx, x + 1, y + 12, 10, 2, '#5d2f9e');
      } else {
        blitSprite(ctx, 'e|turtle|' + (e.facing > 0 ? 'R' : 'L'), ENEMY_ART.turtle, ENEMY_PAL, e.facing > 0, x, y);
      }
      return;
    }
    if (e.type === 'spiky') {
      blitSprite(ctx, 'e|spiky|' + (e.facing > 0 ? 'R' : 'L'), ENEMY_ART.spiky, ENEMY_PAL, e.facing > 0, x, y);
      return;
    }
    blitSprite(ctx, 'e|walker', ENEMY_ART.walker, ENEMY_PAL, false, x, y);
  }

  function drawBoss(ctx, b, cam, frame) {
    const x = Math.round(b.x - cam), y = Math.round(b.y);
    const flash = b.invuln > 0 && Math.floor(frame / 3) % 2 === 0;
    const c1 = flash ? '#ffffff' : '#d83c4c';
    const c2 = flash ? '#ffffff' : '#7a1c2a';
    rect(ctx, x + 2, y + 2, 20, 18, c1);
    rect(ctx, x, y + 8, 24, 14, c1);
    rect(ctx, x + 3, y + 23, 7, 3, '#3b2c3e');
    rect(ctx, x + 14, y + 23, 7, 3, '#3b2c3e');
    rect(ctx, x + 4, y, 5, 4, '#ffd84d');
    rect(ctx, x + 15, y, 5, 4, '#ffd84d');
    rect(ctx, x + 5, y + 10, 4, 4, '#ffffff');
    rect(ctx, x + 15, y + 10, 4, 4, '#ffffff');
    rect(ctx, x + (b.facing > 0 ? 7 : 5), y + 11, 2, 3, '#1a1520');
    rect(ctx, x + (b.facing > 0 ? 17 : 15), y + 11, 2, 3, '#1a1520');
    rect(ctx, x + 8, y + 17, 8, 3, c2);
    // 血条
    rect(ctx, x, y - 8, 24, 4, '#1a1520');
    for (let i = 0; i < b.hp; i++) rect(ctx, x + 1 + i * 7, y - 7, 6, 2, '#ff5a2c');
  }

  function drawPowerup(ctx, u, cam, frame) {
    const x = Math.round(u.x - cam), y = Math.round(u.y);
    if (x + 20 < 0 || x > E.WIDTH + 20) return;
    if (u.type === 'mushroom') blitSprite(ctx, 'p|mushroom', ENEMY_ART.mushroom, POWER_PAL, false, x, y);
    else if (u.type === 'fire') blitSprite(ctx, 'p|fire', ENEMY_ART.fireFlower, POWER_PAL, false, x, y - 2);
    else if (u.type === 'star') {
      const flip = Math.floor(frame / 8) % 2 === 0;
      blitSprite(ctx, 'p|star|' + (flip ? 'L' : 'R'), ENEMY_ART.star, POWER_PAL, flip, x, y);
    } else blitSprite(ctx, 'p|1up', ENEMY_ART.mushroom, POWER_PAL_1UP, false, x, y);
  }

  function drawHUD(ctx, world, game) {
    const p = world.player;
    const score = String(world.score).padStart(6, '0');
    const coins = String(world.coinsCollected + game.save.coins).padStart(2, '0');
    const secs = Math.ceil(world.timeLeft / 60);
    const charName = (global.Entities.CHARACTERS[game.save.selectedCharacter] || {}).name || '噜噜';
    rect(ctx, 0, 0, E.WIDTH, 24, 'rgba(8,12,28,.82)');
    rect(ctx, 0, 23, E.WIDTH, 1, resolveTheme(world.def.theme).pal.g);
    ctx.font = 'bold 8px monospace';
    ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    ctx.fillStyle = '#000';
    const line1 = 'SCORE ' + score + '     COINS x' + coins + '     WORLD ' + world.def.world +
      '     TIME ' + secs +
      (world.mech && world.mech.enabled ? '     ★币 ' + world.mech.gotCount + '/3' : '') +
      (world.def.daily ? '     每日' : '');
    ctx.fillText(line1, 6, 8);
    ctx.fillStyle = '#ffffff';
    ctx.fillText(line1, 5, 7);
    ctx.fillStyle = '#ffd84d';
    const form = p.starTimer > 0 ? '无敌' : (p.fire ? '火力' : (p.big ? '变大' : '普通'));
    ctx.fillText(charName + '  ♥' + game.save.lives + '  [' + form + ']' + (p.hasKey ? '  钥匙' : '') + (p.starTimer > 0 ? '  ★' : ''), 6, 17);
    // 累积奖励：总金币与「再收多少枚 +1 命」进度
    const totalCoins = (game.save.totalCoins || 0) + world.coinsCollected;
    const toNext = 100 - (totalCoins % 100);
    ctx.textAlign = 'right';
    ctx.fillStyle = '#ffd84d';
    ctx.fillText('累计 ' + totalCoins + ' 金币', E.WIDTH - 50, 7);
    ctx.fillStyle = '#7ef08e';
    ctx.fillText('再 ' + toNext + ' 枚 +1 命', E.WIDTH - 50, 17);
    rect(ctx, E.WIDTH - 140, 20, 90, 2, 'rgba(255,255,255,.18)');
    rect(ctx, E.WIDTH - 140, 20, Math.round(90 * (1 - toNext / 100)), 2, '#7ef08e');
    if (world.coinStreak >= 3) {
      ctx.fillStyle = '#7ef08e';
      ctx.textAlign = 'left';
      ctx.fillText('连收 x' + world.coinStreak, 250, 7);
    }
    if (p.combo >= 2) {
      ctx.fillStyle = '#ff6b2c';
      ctx.textAlign = 'left';
      ctx.fillText('连踩 x' + p.combo, 250, 17);
    } else if (world.flagLocked && world.boss && !world.boss.dead) {
      ctx.fillStyle = '#ff6b2c';
      ctx.textAlign = 'left';
      ctx.fillText('BOSS 战', 250, 17);
    }
    // 完美连段：窗口内连续动作累积，进度条显示剩余窗口
    const cfg = global.Config;
    if (cfg && cfg.FEATURES.PERFECT_CHAIN && world.chainCount >= 2) {
      const win = cfg.TUNING.chainWindowFrames || 180;
      const ratio = Math.max(0, Math.min(1, world.chainTimer / win));
      ctx.font = 'bold 8px monospace';
      ctx.textAlign = 'left';
      ctx.fillStyle = '#ffe066';
      ctx.fillText('连段 x' + world.chainCount, 330, 7);
      rect(ctx, 330, 12, 54, 2, 'rgba(255,255,255,.18)');
      rect(ctx, 330, 12, Math.round(54 * ratio), 2, '#ffe066');
    }
    // 大招能量槽：满槽闪烁提示可释放
    if (global.Ult && global.Ult.enabled()) {
      const max = global.Ult.MAX || 100;
      const ratio = Math.max(0, Math.min(1, (p.ultCharge || 0) / max));
      const bx = 6, by = E.HEIGHT - 13;
      rect(ctx, bx, by, 70, 6, 'rgba(0,0,0,.5)');
      const col = p.ultActive > 0 ? '#ff6b2c' : (ratio >= 1 ? '#ffe066' : '#5ca8ff');
      rect(ctx, bx + 1, by + 1, Math.round(68 * ratio), 4, col);
      ctx.font = 'bold 7px monospace';
      ctx.textAlign = 'left';
      ctx.fillStyle = ratio >= 1 && p.ultActive <= 0 ? '#ffe066' : '#d8e0ff';
      ctx.fillText(p.ultActive > 0 ? '大招中' : (ratio >= 1 ? '大招就绪' : '大招'), bx + 74, by + 3);
    }
    // 关卡进度条：随时看到「快到了」的正反馈
    const prog = Math.max(0, Math.min(1, p.x / (world.cols * T - E.WIDTH)));
    rect(ctx, 0, E.HEIGHT - 3, E.WIDTH, 3, 'rgba(0,0,0,.45)');
    rect(ctx, 0, E.HEIGHT - 3, Math.round(E.WIDTH * prog), 3, '#ffd84d');
    rect(ctx, Math.round(E.WIDTH * prog) - 2, E.HEIGHT - 5, 4, 5, '#ffffff');
  }

  function drawWorld(ctx, world, game) {
    const dual = !!(world.phase && world.phase.enabled);
    const theme = dual ? (world.realm === 'B' ? 'phaseB' : 'phaseA') : world.def.theme;
    const ACC = global.Accessibility;
    const opt = ACC ? ACC.get(game && game.save) : null;
    // 手动「特效降级」与自动低帧降级合并到同一个开关
    world.lowFx = ACC ? ACC.fxLow(game && game.save, game && game.perf)
      : !!(game && game.perf && game.perf.low);
    world.accColorBlind = !!(opt && opt.colorBlind);
    const flashK = ACC ? ACC.flashAlpha(opt || {}) : 1;
    const shakeK = ACC ? ACC.shakeScale(opt || {}) : 1;
    const cam = Math.round(world.cameraX);
    const res = resolveTheme(theme);
    ctx.imageSmoothingEnabled = false;
    const sx = world.shake > 0 ? (Math.random() - 0.5) * 2 * world.shakeMag * shakeK : 0;
    const sy = world.shake > 0 ? (Math.random() - 0.5) * 2 * world.shakeMag * shakeK : 0;
    ctx.save();
    ctx.translate(Math.round(sx), Math.round(sy));
    drawBackground(ctx, theme, cam, world.frame, world.lowFx);

    // 只遍历可见列：forEachTile 会扫全图（最长 150×17 格），低配机上纯属浪费；
    // drawTile/drawGhostTile 本就按屏幕坐标裁切，收窄列窗口不改变任何可见输出
    const c0 = Math.max(0, Math.floor(cam / T) - 1);
    const c1 = Math.min(world.cols - 1, Math.ceil((cam + E.WIDTH) / T) + 1);
    for (let c = c0; c <= c1; c++) {
      for (let r = 0; r < world.rows; r++) {
        const t = world.map.get(c, r);
        if (dual && world.map.inactive(c, r)) drawGhostTile(ctx, t, c, r, world, cam);
        else drawTile(ctx, t, c, r, world, res, cam);
      }
    }

    for (const pl of world.platforms) {
      if (pl.layer && pl.layer !== world.realm && pl.layer !== 'both') continue;
      const x = Math.round(pl.x - cam);
      rect(ctx, x, pl.y, pl.w, pl.h, '#d89a52');
      rect(ctx, x, pl.y, pl.w, 2, '#ffe0a0');
      rect(ctx, x, pl.y + pl.h - 2, pl.w, 2, '#8c5626');
    }

    // 四章新机制的绘制（星币 / 扔点 / 风向 / Boss 破绽）
    if (global.Mechanics) global.Mechanics.draw(ctx, world, cam);
    for (const u of world.powerups) drawPowerup(ctx, u, cam, world.frame);
    for (const e of world.enemies) drawEnemy(ctx, e, cam, world.frame);
    if (world.boss && !world.boss.dead) drawBoss(ctx, world.boss, cam, world.frame);
    for (const b of world.bullets) {
      rect(ctx, b.x - cam, b.y, 6, 6, '#2a2438');
      rect(ctx, b.x - cam + 1, b.y + 1, 2, 2, '#ff6b2c');
    }
    for (const f of world.projectiles) {
      const fx = Math.round(f.x - cam);
      if (f.kind === 'fire') {
        rect(ctx, fx, f.y, 6, 6, '#ff6b2c');
        rect(ctx, fx + 1, f.y + 1, 4, 4, '#ffd84d');
        rect(ctx, fx - f.vx, f.y + 2, 3, 2, '#ff9a3c');
      } else {
        rect(ctx, fx, f.y, 5, 5, '#ffe066');
        rect(ctx, fx + 1, f.y + 1, 3, 3, '#fff8d0');
        rect(ctx, fx - f.vx * 0.6, f.y + 1, 2, 2, '#ffd84d');
      }
    }

    const pl = world.player;
    if (!pl.dead || world.status === 'dying') {
      const blink = pl.invuln > 0 && Math.floor(pl.invuln / 4) % 2 === 0;
      if (!blink) {
        const star = pl.starTimer > 0 && Math.floor(world.frame / 3) % 2 === 0;
        const col = star ? ['#ff5a5a', '#ffd84d', '#4be07a', '#5ca8ff'][Math.floor(world.frame / 4) % 4] : (pl.fire ? '#ff6b2c' : null);
        if (col && !world.lowFx) {
          ctx.save();
          ctx.globalAlpha = 0.35;
          rect(ctx, pl.x - cam - 1, pl.y - 1, pl.w + 2, pl.h + 2, col);
          ctx.restore();
        }
        drawCharacter(ctx, pl.char.id, pl.x - cam, pl.y, pl.w, pl.h, pl.facing, pl.anim, pl.big, {
          jump: !pl.onGround, skid: pl.skid
        });
        if (pl.doubleJumpFx > 0 && !world.lowFx) {
          const r = Math.max(0, 10 - (12 - pl.doubleJumpFx));
          // 半径必须非负且有限，否则 ctx.arc 会抛 IndexSizeError 导致整帧渲染崩溃
          if (r > 0) {
            ctx.globalAlpha = pl.doubleJumpFx / 12;
            ctx.strokeStyle = '#ffffff';
            ctx.lineWidth = 1;
            ctx.beginPath();
            ctx.arc(pl.x - cam + pl.w / 2, pl.y + pl.h, r, 0, Math.PI * 2);
            ctx.stroke();
            ctx.globalAlpha = 1;
          }
        }
      }
    }

    for (const pt of world.particles) {
      if (world.lowFx && (world.frame + pt.life) % 2 === 0) continue;
      ctx.globalAlpha = Math.max(0, pt.life / pt.maxLife);
      rect(ctx, pt.x - cam, pt.y, pt.size, pt.size, pt.color);
    }
    ctx.globalAlpha = 1;
    const flyLife = (global.Config && global.Config.TUNING.juiceFlyerLife) || 42;
    for (const f of world.flyers || []) {
      const fx = f.x - cam, fy = f.y;
      ctx.globalAlpha = Math.max(0, Math.min(1, (flyLife - f.t) / 12));
      rect(ctx, fx - 2, fy - 2, 4, 4, f.kind === 'star' ? '#ffe066' : '#ffd84d');
      rect(ctx, fx - 1, fy - 1, 2, 2, '#ffffff');
    }
    ctx.globalAlpha = 1;
    for (const q of world.popups) {
      ctx.globalAlpha = Math.min(1, q.life / 15);
      ctx.font = q.big ? 'bold 10px monospace' : 'bold 7px monospace';
      ctx.textAlign = 'center';
      ctx.fillStyle = '#000';
      ctx.fillText(q.text, q.x - cam + 1, q.y + 1);
      ctx.fillStyle = q.color;
      ctx.fillText(q.text, q.x - cam, q.y);
    }
    ctx.globalAlpha = 1;
    ctx.restore();

    if (world.flash > 0) {
      ctx.globalAlpha = Math.min(0.35, world.flash / 30) * flashK;
      rect(ctx, 0, 0, E.WIDTH, E.HEIGHT, world.flash > 8 ? '#ff5a4a' : '#ffffff');
      ctx.globalAlpha = 1;
    }

    drawHUD(ctx, world, game);

    // 切界瞬间 3 帧全屏反色（difference 叠加白屏）
    if (dual && world.phase.invert > 0) {
      ctx.save();
      ctx.globalCompositeOperation = 'difference';
      ctx.globalAlpha = flashK;
      rect(ctx, 0, 0, E.WIDTH, E.HEIGHT, '#ffffff');
      ctx.restore();
    }
  }

  global.Render = { THEMES, ART, drawCharacter, drawPortrait, drawWorld, rect, drawBackground };
})(typeof window !== 'undefined' ? window : globalThis);
