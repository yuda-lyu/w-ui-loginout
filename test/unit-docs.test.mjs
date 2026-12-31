import assert from 'assert'
import fs from 'fs'
import path from 'path'
import { fdSrcAbs } from './tools/srcDir.mjs'


//unit-docs: README與src之JSDoc須與實作一致
//斷言對應規則帳本(sgud/rule/rulebook.md)之R9
describe('unit-docs', function() {

    //驗證修前為紅時, 以環境變數WUL_README指向修前之README副本(src目錄同WUL_FDSRC)
    let readme = fs.readFileSync(process.env.WUL_README || './README.md', 'utf8')
    let src = fs.readFileSync(path.join(fdSrcAbs(), 'WUiLoginout.mjs'), 'utf8')

    //exampleOf, 取「let ll = wui('wperm', {」起至其對應之「})」之範例段
    let exampleOf = (c, prefix = '') => {
        let head = `${prefix}let ll = wui('wperm', {`
        let i = c.indexOf(head)
        assert.ok(i >= 0, `找不到範例: ${head}`)
        let j = c.indexOf(`${prefix}})`, i)
        assert.ok(j > i)
        return c.slice(i, j)
    }

    it('DC1 README與JSDoc之範例把網址鍵置於opt.params(實作只讀opt.params)', function() {
        for (let ex of [exampleOf(readme), exampleOf(src, ' * ')]) {
            let iParams = ex.indexOf('params: {')
            assert.ok(iParams > 0, ex)
            for (let k of ['logIn:', 'logOut:', 'checkToken:']) {
                let ik = ex.indexOf(k)
                assert.ok(ik > iParams, `${k} 須在 params 之內: ${ex}`)
            }
        }
    })

    it('DC2 README之UMD用法載明全域名與只需載入本檔, dev source code連到本repo', function() {
        assert.ok(readme.includes(`window['w-ui-loginout']`))
        assert.ok(readme.includes('No other script is required.'))
        assert.ok(readme.includes('(https://github.com/yuda-lyu/w-ui-loginout/blob/master/src/WUiLoginout.mjs)'))
        assert.ok(!readme.includes('w-cluster'))
    })

    it('DC3 README載明瀏覽器端工具、Node只可載入', function() {
        assert.ok(readme.includes('In Node.js it can be loaded'))
    })

    it('DC4 JSDoc: params型別Object、retry只用於detect、detect回傳停止函數、錯誤物件{text,msg}與回呼拋錯之處置', function() {
        assert.ok(src.includes('@param {Object} [opt.params={}]'))
        assert.ok(!src.includes('@param {String} [opt.params={}]'))
        assert.ok(src.includes('[opt.retry=3] 輸入detect檢查令牌失敗時之重試次數'))
        assert.ok(src.includes('detect啟動成功時回傳停止偵測函數'))
        assert.ok(src.includes('任一實例之logout皆停止同一專案全部實例進行中之偵測'))
        assert.ok(src.includes('login、logout、detect之錯誤物件一律為{text,msg}'))
        assert.ok(src.includes('回呼拋錯之處置'))
    })

    it('DC5 README與JSDoc載明容許中斷: 選項與回呼、建議值、可容許之狀態碼、暫時無法判定之回覆由procCheckToken回傳真值', function() {
        for (let c of [readme, src]) {
            for (let k of ['timeErrorTolerant: 30000', 'procError: (err) =>', 'procRecover: () =>', '408、429、502、503、504', '401、403、500', '暫時無法判定']) {
                assert.ok(c.includes(k), k)
            }
            assert.ok(/30000 ?至 ?60000/.test(c)) //建議值
            assert.ok(/達容許時間之一半/.test(c)) //請求一直沒有回應者之procError時機
            assert.ok(/檢查請求正常之回應時間之兩倍/.test(c))

            //停頓之計算: 不計入, 接續累計, 兩種界線與分不出來者照計
            for (let k of ['停頓不計', '接續累計', '加 ?5 ?秒', '加 ?90 ?秒', '分不出來而照計']) {
                assert.ok(new RegExp(k).test(c), k)
            }
            assert.ok(!c.includes('重新起算'))

            //到時多等一次: 睡前之檢查已失敗或仍在途皆同, 晚於容許時間之上限
            for (let k of ['每次中斷會多等一次觸發再判定', '睡前之檢查已失敗或仍在途皆同', '約兩次觸發之間隔才通知', '合計不超過三次']) {
                assert.ok(c.includes(k), k)
            }

            //範例於判定令牌之前先略過暫時無法判定之回覆
            let i = c.indexOf(`if (res.data.msg === 'ipBlocked') {`)
            assert.ok(i > 0)
            assert.ok(/^.*\r?\n[^\n]*return true/.test(c.slice(i)))
            assert.ok(c.indexOf(`return res.data.state === 'success'`, i) > i)
        }
    })

    it('DC6 README之Breaking changes逐項列出', function() {
        let i = readme.indexOf('## Breaking changes')
        assert.ok(i > 0)
        let sec = readme.slice(i, readme.indexOf('\n## ', i + 1))
        for (let k of ['晚於 1.0.108', 'encodeURIComponent', '全部出現處皆取代', '`timePeriod` 超過 2147483647', '`retry` 只收 0 以上之有限整數', '只認一般物件之自有屬性', '十六進位', '編碼兩次', '`urlForVerify`、`apiName`、`apiNameForVerify` 給了而無效即拋錯']) {
            assert.ok(sec.includes(k), k)
        }
        assert.ok(!sec.includes('不受影響;')) //含保留字元之權杖, 伺服器收到之值會改變

        //timePeriod與timeWaitAnimation皆不再接受十六進位字串
        let li = sec.split('\n').find((v) => v.includes('十六進位'))
        assert.ok(li.includes('`timePeriod` 改用預設 2000') && li.includes('`timeWaitAnimation` 改用預設 0'), li)
    })

    it('DC7 範例內w-web-sso之登出網址為其實際路由api/logoutByToken', function() {
        for (let c of [readme, src]) {
            let urls = c.match(/sso\/api\/logout[A-Za-z]*/g)
            assert.ok(urls !== null)
            assert.deepStrictEqual([...new Set(urls)], ['sso/api/logoutByToken'])
        }
    })

    it('DC8 retry與timeErrorTolerant載明有效範圍之上限9007199254740991', function() {
        let row = readme.split('\n').find((v) => v.startsWith('| `timeErrorTolerant` |'))
        assert.ok(row.includes('0 至 9007199254740991'), row)
        let li = readme.split('\n').find((v) => v.startsWith('- **`retry` 只收'))
        assert.ok(li.includes('9007199254740991'), li)
        let pr = src.split('\n').find((v) => v.includes('@param {Integer} [opt.retry=3]'))
        assert.ok(pr.includes('0至9007199254740991'), pr)
        let pt = src.split('\n').find((v) => v.includes('timeErrorTolerant為暫時無法檢查令牌時之容許毫秒整數'))
        assert.ok(pt.includes('0至9007199254740991'), pt)
    })

    it('DC9 README之Breaking changes列出晚於1.0.111之變更, JSDoc載明登入被取代時之固定訊息與多實例之限制', function() {
        let i = readme.indexOf('晚於 1.0.111 之版本')
        assert.ok(i > readme.indexOf('## Breaking changes'))
        let sec = readme.slice(i, readme.indexOf('晚於 1.0.108 之版本'))
        for (let k of ['login superseded', '`state` 為 `success`', '`keyGlobal`', 'localStorage', '純空白', '`getValue`', '`getApi`', '`params` 須為一般物件', 'invalid site: must be a non-empty string', '共用']) {
            assert.ok(sec.includes(k), k)
        }
        for (let k of ['login superseded', '登入已被後續之登入或登出取代', 'invalid opt.keyGlobal: must be a key not used by another site', '只認state為success']) {
            assert.ok(src.includes(k) && src.indexOf(k) > 0, k)
        }
    })

    it('DC10 驗證結果之說明: README與JSDoc皆載明state為error者以驗證失敗回報並帶伺服器之msg, 其餘非success者為無法取得使用者資訊', function() {
        let li = readme.split('\n').find((v) => v.startsWith('- **驗證端點須回 `state` 為 `success`**'))
        for (let k of ['`state` 為 `error` 者仍為「登入時驗證失敗」', '伺服器之 `msg`', '「登入時無法取得使用者資訊」']) {
            assert.ok(li.includes(k), k)
        }
        let doc = src.split('\n').find((v) => v.includes('login之驗證結果只認state為success'))
        for (let k of ['state為error者為登入時驗證失敗並以其msg為錯誤內容', '登入時無法取得使用者資訊']) {
            assert.ok(doc.includes(k), k)
        }
    })

    it('DC11 登出停止同一專案全部實例之偵測、登入等待期間之登出: README與JSDoc一致, 並列入晚於1.0.112之變更', function() {
        let i = readme.indexOf('晚於 1.0.112 之版本')
        assert.ok(i > readme.indexOf('## Breaking changes'))
        let sec = readme.slice(i, readme.indexOf('晚於 1.0.111 之版本'))
        for (let k of ['全部實例', '「令牌已清除」', '`timeWaitAnimation`', '同一權杖', 'login superseded']) {
            assert.ok(sec.includes(k), k)
        }
        assert.ok(readme.slice(0, readme.indexOf('## Breaking changes')).includes('任一實例之 `logout` 皆停止該專案全部實例進行中之偵測'))
        assert.ok(src.includes('任一實例之logout皆停止同一專案(site)全部實例進行中之偵測'))
        assert.ok(!src.includes('logout會停止進行中之偵測'))
    })

    it('DC12 登入與登出之結果: README與JSDoc載明afterLogin、afterLogout收到{state,data}與兩種state各自之data, procLogout須回傳真值', function() {
        let usage = readme.slice(0, readme.indexOf('## Breaking changes'))
        for (let k of ['`login`、`logout` 皆 resolve 為 `{ state, data }`', '| `true`(成功) | `{ token, user }` | `{ token }` |', '| `false`(失敗) | `{ text, msg }` | `{ text, msg }` |', '回傳假值或未回傳(`undefined`)者視為登出失敗', '未回傳者視為登出失敗', '`afterLogin` 收到 `{ state: false, data: <該錯誤> }`']) {
            assert.ok(usage.includes(k), k)
        }
        for (let k of ['login與logout皆resolve為{state,data}，afterLogin與afterLogout收到同一物件', 'data於login為{token,user}，於logout為{token}', '回傳假值或沒有回傳(undefined)者視為登出失敗']) {
            assert.ok(src.includes(k), k)
        }
        assert.ok(!/呼叫 `afterLogin` 與 `loginError`/.test(readme)) //兩者所收到者不同, 不併為一句
    })

    it('DC13 params之鍵與開發模式: README與JSDoc載明內建流程讀取之鍵、其餘由使用端取用, 令牌error視為無效', function() {
        let i = readme.indexOf('### `params` 之鍵')
        let sec = readme.slice(i, readme.indexOf('\n### ', i + 1))
        assert.deepStrictEqual(sec.match(/^\| `\w+` \| `\w+` \|/gm), ['| `checkToken` | `detect` |', '| `logOut` | `logout` |'])
        for (let k of ['logIn', 'goSSO', 'goPerm', 'getUrl', 'getValue']) {
            assert.ok(sec.includes(k), k)
        }
        assert.ok(src.includes('內建流程讀取之鍵只有checkToken(detect)與logOut(logout)'))
        for (let ex of [exampleOf(readme), exampleOf(src, ' * ')]) {
            let k = ex.indexOf('以下三鍵不被內建流程讀取')
            assert.ok(k > ex.indexOf('checkToken:'), ex)
            assert.ok(['logIn:', 'goSSO:', 'goPerm:'].every((v) => ex.indexOf(v) > k), ex)
        }
        assert.ok(readme.includes('所用權杖為 `error` 者視為無效權杖,不送出驗證請求'))
        assert.ok(src.includes(`所用令牌為'error'者視為無效令牌，不送出驗證請求`))
    })

    it('DC14 README之Breaking changes列出晚於1.0.113之變更', function() {
        let i = readme.indexOf('晚於 1.0.113 之版本')
        assert.ok(i > readme.indexOf('## Breaking changes'))
        let sec = readme.slice(i, readme.indexOf('晚於 1.0.112 之版本'))
        for (let k of [`\`getValue('site')\` 固定為建構時之專案名稱`, '網址上之權杖才被移除者', 'login superseded', '開發模式下所用權杖為 `error`']) {
            assert.ok(sec.includes(k), k)
        }
    })

})
