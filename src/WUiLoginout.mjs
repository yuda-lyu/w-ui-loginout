import get from 'lodash-es/get.js'
import isDev from 'wsemi/src/isDev.mjs'
import isstr from 'wsemi/src/isstr.mjs'
import isestr from 'wsemi/src/isestr.mjs'
import iseobj from 'wsemi/src/iseobj.mjs'
import isPlainObj from 'wsemi/src/isPlainObj.mjs'
import isfun from 'wsemi/src/isfun.mjs'
import delay from 'wsemi/src/delay.mjs'
import replace from 'wsemi/src/replace.mjs'
import getTimeHp from 'wsemi/src/getTimeHp.mjs'
import getOptReader from 'wsemi/src/getOptReader.mjs'
import pmConvertResolve from 'wsemi/src/pmConvertResolve.mjs'
import httpGet from './httpGet.mjs'


//STATUS_UNKNOWN, 無從得知令牌是否有效之狀態碼: 伺服器或其前方之代理暫時無法處理, 回應與令牌無關
let STATUS_UNKNOWN = [408, 429, 502, 503, 504]


//SUSPEND_MARGIN, 判定頁面曾停頓(睡眠、分頁凍結、對話框擋住頁面)之餘裕(ms): 背景分頁之計時器會被節流至每分鐘一次, 相鄰兩次觸發至多相隔輪詢週期加1分鐘, 另留30秒
let SUSPEND_MARGIN = 90 * 1000


//SUSPEND_MARGIN_VISIBLE, 頁面可見時判定曾停頓之餘裕(ms): 可見之頁面計時器不被節流, 只需容納頁面繁忙所致之延後
let SUSPEND_MARGIN_VISIBLE = 5 * 1000


//sessions, 各專案(site)之登入狀態, 同一專案之各實例共用同一localStorage鍵, 故以專案為單位而不以實例
let sessions = new Map()


//getSession, 取專案之登入狀態{epoch,epochSaved,tokenSaved,logins,detects}: epoch為世代, 每次登入開始與登出開始皆遞增, 登入完成時世代已不同者即不得改動令牌; epochSaved與tokenSaved為最近一次寫入令牌之登入之世代與該令牌(令牌清除後為空字串); logins為尚未完成之登入{token,tokenKept,tokensOut}, 供登出完成時記下所登出之令牌; detects為各實例(以其conf為鍵)進行中之偵測, 供任一實例登出時全部停止
function getSession(site) {
    if (!sessions.has(site)) {
        sessions.set(site, { epoch: 0, epochSaved: 0, tokenSaved: '', logins: new Set(), detects: new Map() })
    }
    return sessions.get(site)
}


//nextEpoch, 世代遞增並回傳新世代
function nextEpoch(session) {
    session.epoch += 1
    return session.epoch
}


//isUrl, 檢查是否為可送出請求之網址字串, 空字串與純空白皆否(純空白會被瀏覽器當成目前頁面之網址)
function isUrl(url) {
    return isestr(url) && url.trim() !== ''
}


//addToken, 令牌編碼後併入網址, 網址已含查詢字串者接於其後
function addToken(url, token) {
    return `${url}${url.includes('?') ? '&' : '?'}token=${encodeURIComponent(token)}`
}


//toErr, 對外錯誤一律為{text,msg}: 已是此形狀者原樣回傳, 否則(流程中之非預期例外)包成{text,msg}, msg為原拋出值
function toErr(err, text) {
    if (iseobj(err) && isestr(err.text) && Object.prototype.hasOwnProperty.call(err, 'msg')) {
        return err
    }
    return {
        text,
        msg: err,
    }
}


//isUnknown, 檢查令牌之錯誤{text,msg}是否為無從得知令牌是否有效: 沒有得到回應(httpGet之網路錯誤不帶status), 或狀態碼屬STATUS_UNKNOWN
function isUnknown(err) {
    let status = get(err, 'msg.status')
    return status === undefined || STATUS_UNKNOWN.includes(status)
}


//isPageVisible, 頁面目前是否可見, 無從得知者(沒有document)視為不可見
function isPageVisible() {
    return get(window, 'document.visibilityState') === 'visible'
}


//isWait, 回呼之回傳值是否須等待: 有then方法之物件或函數皆是(原生Promise、其他Promise函式庫、查詢建構器等), 同await之判定; 其餘直接為結果而不經await, 使同步回傳者其後之步驟不延後
function isWait(r) {
    return isfun(get(r, 'then')) //讀取then即拋錯者於此拋出而視同該回呼拋錯; 若改以isThenable判定則得false, 該物件為真值而使驗證通過
}


//notify, 呼叫結束通知類之回呼(非函數者略過), 不等待其完成; 其拋錯不吞(成為未處理之rejection), 亦不影響呼叫端後續之流程
function notify(fun, ...args) {
    if (isfun(fun)) {
        (async () => fun(...args))()
    }
}


/**
 * 前端界面用之使用者登入出輔助功能函數
 *
 * 本套件為瀏覽器端工具(使用window、localStorage與內建fetch)，於Node僅可載入，呼叫需瀏覽器環境
 *
 * login、logout、detect之錯誤物件一律為{text,msg}，text為說明文字，msg之型別依情況而異:
 * login之連線錯誤為字串(例'Error: Request failed with status code 500')；logout、detect之連線錯誤為Error物件(非2xx時帶status與response)；
 * 流程中之非預期例外為原拋出值(text為'登入時發生例外'、'登出時發生例外'、'驗證令牌時發生例外')；其餘為字串代碼、伺服器回傳之msg或回應物件
 *
 * login與logout皆resolve為{state,data}，afterLogin與afterLogout收到同一物件：state為true代表成功，data於login為{token,user}，於logout為{token}；state為false代表失敗，data為錯誤物件{text,msg}；
 * loginSuccess、loginError、logoutSuccess、logoutError只收到其中之data
 *
 * 上列回呼與afterGetUser、logout之procLogout、detect之procCheckToken可同步回傳，亦可回傳Promise或其他有then方法之物件，後者皆等待其完成才繼續，被拒絕者視同該回呼拋錯；detect之procLogout、procError、procRecover只作通知，不等待
 *
 * logout之procLogout(res)判定登出之回應是否成功，須回傳真值(或最終結果為真值之Promise)代表成功，回傳假值或沒有回傳(undefined)者視為登出失敗，錯誤物件為{text:'登出失敗',msg:該回應}；未給時任何2xx回應皆視為成功；登出失敗者亦清除令牌(例外見下)
 *
 * opt.params內由內建流程讀取之鍵只有checkToken(detect)與logOut(logout)，其餘之鍵(例如範例之logIn、goSSO、goPerm)由使用端以getUrl(取代佔位後之網址)或getValue(原值)取用
 *
 * 網址含localhost時視為開發模式：取不到令牌者改用opt.defToken；所用令牌為'error'者視為無效令牌，不送出驗證請求，供測試無效令牌之情形
 *
 * login之驗證結果只認state為success且msg為有內容之物件(即使用者物件)；state為error者為登入時驗證失敗並以其msg為錯誤內容，其餘一律為登入時無法取得使用者資訊
 *
 * login與logout先後呼叫時以後呼叫者為準(只於同一頁面內判定，不含其他分頁):
 * login完成前又呼叫login、logout，或較早呼叫而尚未完成之logout於其間登出了同一令牌者，該次login不論成敗皆不生效，不寫入亦不清除令牌，結果之state為false，data為{text:'登入已被後續之登入或登出取代',msg:'login superseded'}，照常呼叫afterLogin與loginError；登入尚在等待連線動畫(timeWaitAnimation)時該logout已完成者亦同，等待結束時網址與localStorage皆無令牌者，以該logout清除前login會取得之令牌計；
 * logout完成時清除令牌，惟登出期間已另以其他令牌登入成功者不清除；前一次logout之請求尚未完成而再次呼叫者，同一網址不重複送出請求，各次之回呼照常呼叫；
 * 無法寫入localStorage時login視為失敗，無法清除時logout視為失敗；
 * 任一實例之logout皆停止同一專案(site)全部實例進行中之偵測，不論登出成敗，其detect不再呼叫任何回呼，之後可重新呼叫detect
 *
 * 各實例以自己建構時之設定為準，getValue('site')固定為建構時之專案名稱；同一頁面使用多個專案(site)時須各給不同之keyGlobal，已為其他專案所用者拋錯'invalid opt.keyGlobal: must be a key not used by another site'
 *
 * 回呼拋錯之處置:
 * 流程內回呼(login之afterGetUser、logout之procLogout、detect之procCheckToken)拋錯視為該流程失敗，錯誤包成{text,msg}後走錯誤通道；
 * 結束通知回呼(afterLogin、loginSuccess、loginError、afterLogout、logoutSuccess、logoutError、detect之procLogout、procError、procRecover)拋錯不吞，
 * login與logout以原拋出值reject，detect之procLogout、procError、procRecover於計時器內呼叫故成為未處理之rejection；結束通知被呼叫前，本套件之狀態變更皆已完成
 *
 * 設定物件(本函數與login、logout、detect之opt)須為一般物件，只讀其自有屬性，無效之值視為未給而取預設值；
 * 例外為本函數之urlForVerify、apiName、apiNameForVerify，三者決定令牌送往何處，給了而無效(含讀取時拋錯，urlForVerify另含純空白)即拋錯而不改用預設值，訊息例如'invalid opt.urlForVerify: must be a string'，本函數之opt給了而非一般物件者拋錯'invalid opt: must be a readable object'
 *
 * detect之選項(皆為選填):
 * timePeriod為輪詢週期毫秒整數(1至2147483647，預設2000)；
 * procCheckToken(res)判定檢查令牌之回應是否有效，回傳真值(或最終結果為真值之Promise)代表有效，未給時任何2xx回應皆視為有效；
 * procLogout(err)於偵測因失敗而停止時呼叫一次，err為{text,msg}；
 * timeErrorTolerant為暫時無法檢查令牌時之容許毫秒整數(0至9007199254740991，預設0代表不容許，重試後仍失敗即停止並呼叫procLogout)，見下；
 * procError(err)於容許期間每次中斷呼叫一次，err為{text,msg}，時機為該次檢查(含重試)失敗時，請求一直沒有回應者則於已用時間達容許時間之一半時；procRecover()於其後第一次檢查成功時呼叫一次；未給timeErrorTolerant或為0時兩者皆不呼叫
 *
 * detect之容許中斷(timeErrorTolerant大於0):
 * 只容許無從得知令牌是否有效者，即沒有得到回應(網路錯誤、請求懸置)與狀態碼408、429、502、503、504；其餘狀態碼(含401、403、500)、localStorage內之令牌已清除、procCheckToken回傳否或拋錯，皆立即停止並呼叫procLogout；同一輪之重試中曾得到上列其餘狀態碼者，以該錯誤呼叫procLogout；
 * 以經過時間計，自第一次無從得知之檢查送出時起累計，任一次檢查得到2xx即歸零，達容許時間仍未恢復即停止並以最後一次之錯誤呼叫procLogout；
 * 只計頁面實際在執行之時間，裝置睡眠、分頁凍結或對話框(例如alert)擋住頁面之停頓不計，恢復後接續累計；停頓由計時器久未觸發得知，頁面可見時為超過timePeriod加5秒，分頁在背景時瀏覽器會把計時器放慢至每分鐘一次，故為超過timePeriod加90秒，未超過者分不出來而照計；
 * 分頁在背景時照計之間隔可能含短暫睡眠，故已用時間達容許時間而該次觸發距前次已逾兩個週期者，每次中斷會多等一次觸發再判定，睡前之檢查已失敗或仍在途皆同；至多晚於容許時間約兩次觸發之間隔才通知，最後一次檢查沒有立即失敗者另加其等待時間，合計不超過三次；
 * 容許時間須大於檢查請求正常之回應時間之兩倍，否則回應較慢之請求會被當成中斷；建議30000至60000，可涵蓋伺服器重新啟動或網路切換，設得愈長則伺服器真正停止服務時使用者愈晚得知
 *
 * 檢查令牌之回應為暫時無法判定者(例如伺服器回報該來源暫時被封鎖)不代表令牌失效，procCheckToken應回傳真值以略過該輪，見範例
 *
 * @param {String} site 輸入專案名稱字串，須為非空字串，否則拋錯'invalid site: must be a non-empty string'
 * @param {Object} [opt={}] 輸入設定物件，預設{}
 * @param {Object} [opt.params={}] 輸入儲存至全域window參數物件，須為一般物件，否則視為未給，可含網址模板例如logOut、checkToken，兩者為空字串或純空白者視為未設定，模板內可用{token}、{origin}、{originNoPort}、{base}、{baseNoPort}，{base}為目前頁面所在資料夾之網址(路徑末段不以「/」結尾者視為檔名而去除)，{originNoPort}、{baseNoPort}為去除埠號者，各佔位之全部出現處皆取代，{token}以encodeURIComponent編碼，預設{}
 * @param {String} [opt.keyGlobal='___params___'] 輸入取得全域window參數用鍵字串，以字面使用，不同專案須各給不同之鍵，預設'___params___'
 * @param {Integer} [opt.timeWaitAnimation=0] 輸入等待連線動畫展示延遲時間毫秒整數，0至2147483647，預設0
 * @param {String} [opt.defToken='sys'] 輸入預設token字串，預設'sys'
 * @param {String} [opt.apiName='api'] 輸入預設api用子目錄字串，須為非空字串，給了而無效時拋錯，預設'api'
 * @param {String} [opt.apiNameForVerify='getUserByToken'] 輸入apiName子目錄下，須呼叫傳入token取得使用者物件之api名稱字串，須為非空字串，給了而無效時拋錯，預設'getUserByToken'
 * @param {String} [opt.urlForVerify=''] 輸入指定api網址字串，呼叫傳入token取得使用者物件，若給非空字串則會取消使用apiNameForVerify之功能，令牌以查詢參數token併入，網址可已含查詢字串，給''代表不指定，給了而非字串或為純空白時拋錯，預設''
 * @param {Integer} [opt.retry=3] 輸入detect檢查令牌失敗時之重試次數整數，0至9007199254740991，預設為3
 * @returns {Object} 回傳輔助函數物件，可使用'parseUrl'、'getTokenFromUrl'、'getToken'、'getValue'、'getUrl'、'getApi'、'login'、'detect'、'logout'；getValue(key)之鍵以字面比對，不解析路徑；getApi(path)之path須為非空字串，否則以字串'invalid path: must be a non-empty string' reject；detect啟動成功時回傳停止偵測函數，未設定params.checkToken時reject{text,msg}；同一實例重複呼叫detect會取代該實例進行中之偵測，任一實例之logout皆停止同一專案全部實例進行中之偵測；logout之procLogout與detect之procCheckToken收到之回應為{data,status,statusText,headers}
 * @example
 * import wui from 'w-ui-loginout/src/WUiLoginout.mjs'
 *
 * function loginSuccess(data) {
 *     console.log('login success', data.user)
 *     // vo.$ui.updateConnState('已連線')
 *     // vo.$ui.updateUserToken(data.token)
 *     // vo.$ui.updateUserSelf(data.user)
 * }
 *
 * function loginError(data) {
 *     console.log('login error', data)
 *     // vo.$ui.updateConnState(data.text)
 *     // vo.$ui.updateUserToken('')
 *     // vo.$ui.updateUserSelf(get(vo, `$store.state.userDef`))
 *     // vo.ready = false
 *     // vo.msg = data.msg
 * }
 *
 * //login
 * console.log('login...')
 * let ll = wui('wperm', {
 *     params: {
 *         // logOut: '{base}sso/api/logoutByToken?token={token}', //logout讀取
 *         // checkToken: '{base}sso/api/checkToken?token={token}', //detect讀取
 *         //以下三鍵不被內建流程讀取, 由使用端取用, 例如ll.getUrl('goSSO')取得取代佔位後之網址, ll.getValue('goSSO')取得原字串
 *         // logIn: '{base}sso/', //sso之登入頁, 登入後轉往sso後台為該使用者設定之網址
 *         // goSSO: '{base}sso/?token={token}',
 *         // goPerm: '{baseNoPort}perm/?token={token}',
 *     },
 * })
 * ll.login({
 *     afterGetUser: null,
 *     afterLogin: null,
 *     loginSuccess,
 *     loginError,
 * })
 * // vo.ll = ll
 *
 * //detect, 登入成功後定期檢查令牌, 須設定params.checkToken
 * // ll.detect({
 * //     timeErrorTolerant: 30000, //暫時無法檢查令牌時之容許毫秒數, 預設0代表不容許
 * //     procCheckToken: (res) => {
 * //         if (res.data.msg === 'ipBlocked') {
 * //             return true //伺服器暫時無法判定, 不當成令牌失效, 略過該輪(判斷方式依伺服器之回應格式而定)
 * //         }
 * //         return res.data.state === 'success'
 * //     },
 * //     procError: (err) => {
 * //         console.log('connection lost', err.text)
 * //     },
 * //     procRecover: () => {
 * //         console.log('connection recovered')
 * //     },
 * //     procLogout: (err) => {
 * //         console.log('detect stopped', err.text)
 * //     },
 * // })
 *
 */
function WUiLoginout(site, opt = {}) {

    //check site
    if (!isestr(site)) {
        throw new Error('invalid site: must be a non-empty string')
    }

    //rd, 依序預讀各鍵使debug最後才讀
    let rd = getOptReader('w-ui-loginout', opt, { keys: ['params', 'keyGlobal', 'timeWaitAnimation', 'defToken', 'apiName', 'apiNameForVerify', 'urlForVerify', 'retry'] })

    //params
    let params = rd('params', {}, isPlainObj, 'a plain object')
    // console.log('params', params)

    //keyGlobal
    let keyGlobal = rd('keyGlobal', '___params___', isestr, 'a non-empty string')

    //timeWaitAnimation, 等待連線動畫展示延遲時間
    let timeWaitAnimation = rd.int('timeWaitAnimation', 0, { use: 'timer', min: 0 }, 'an integer from 0 to 2147483647')

    //defToken
    let defToken = rd('defToken', 'sys', isestr, 'a non-empty string')

    //apiName, 與apiNameForVerify、urlForVerify決定令牌送往何處, 給了而無效即拋錯, 不改用預設而送往使用端沒有指定之處
    let apiName = rd.strict('apiName', 'api', isestr, 'a non-empty string')

    //apiNameForVerify
    let apiNameForVerify = rd.strict('apiNameForVerify', 'getUserByToken', isestr, 'a non-empty string')

    //urlForVerify, 空字串代表不指定
    let urlForVerify = rd.strict('urlForVerify', '', isstr, 'a string')
    if (urlForVerify !== '' && !isUrl(urlForVerify)) {
        throw new Error('invalid opt.urlForVerify: must be a non-blank string')
    }

    //retry
    let retry = rd.int('retry', 3, { min: 0 }, 'a non-negative integer')

    //urlOrigin
    let urlOrigin = window.location.origin

    //urlBase, 目前頁面所在資料夾之網址: 去除路徑末段之檔名(同頁面內相對連結之規則), 以/app/index.html開頁者同以/app/開頁
    let urlBase = window.location.origin + window.location.pathname.replace(/[^/]*$/, '')

    //urlOriginNoPort, urlBaseNoPort, 取代開發階段perm用IIS反向代理架設, 網址無port得取代掉
    let urlOriginNoPort = urlOrigin
    let urlBaseNoPort = urlBase
    if (isestr(window.location.port)) {
        let p = `:${window.location.port}`
        urlOriginNoPort = urlOriginNoPort.replace(p, '')
        urlBaseNoPort = urlBaseNoPort.replace(p, '')
    }

    //check, 同一全域鍵已為其他專案所用者拒絕, 不覆寫其設定
    let siteUsed = get(window, [keyGlobal, 'site'])
    if (isestr(siteUsed) && siteUsed !== site) {
        throw new Error('invalid opt.keyGlobal: must be a key not used by another site')
    }

    //conf, 本實例之設定, 各函數一律讀此物件而不經window取用(window內者可能已換成其他實例之設定)
    let conf = {
        ...params,
        site,
        origin: urlOrigin,
        originNoPort: urlOriginNoPort,
        base: urlBase,
        baseNoPort: urlBaseNoPort,
    }

    //save, 儲存至window供全域使用, 與conf為同一物件, 就地改寫者照常採用(site除外, 見getValue)
    window[keyGlobal] = conf

    //session
    let session = getSession(site)


    //keyToken, localStorage儲存token之鍵, 格式為公開契約(下游直接讀寫)不可改
    let keyToken = (s) => {
        return `${s}:userToken`
    }


    //setToken, 寫入或清除(給空字串)localStorage內之令牌, 為唯一之寫入處; 只由世代未變之登入寫入, 故寫入當下之世代即該登入之世代; 回傳null代表完成, 無法寫入(例如空間不足或瀏覽器停用)者回傳所拋出之值
    let setToken = (token) => {
        try {
            localStorage.setItem(keyToken(site), token) //[localStorage:token]
        }
        catch (err) {
            return err
        }
        session.tokenSaved = token //清除時一併清掉, 不於記憶體留下已登出之令牌
        if (token !== '') {
            session.epochSaved = session.epoch
        }
        return null
    }


    //keepToken, 登出清除令牌前, 替尚未取得令牌之登入留下其此時會取得之令牌(依序為網址、localStorage), 使其結果與清除前已取得者相同; 網址上之令牌可能於登入取得前被應用移除, 故一併留下
    let keepToken = () => {
        let logins = Array.from(session.logins).filter((v) => v.token === '')
        if (logins.length === 0) {
            return
        }
        let token = ''
        try {
            token = getToken()
        }
        catch (err) {
            return //無法讀取localStorage者不留, 登出照常進行; 該登入其後自行讀取, 仍無法讀取者以該錯誤回報, 已可讀取者以當時之內容計
        }
        if (isestr(token)) { //皆無者(已由前一次登出清除)保留該次所留下者
            logins.forEach((v) => {
                v.tokenKept = token
            })
        }
    }


    //parseUrl
    let parseUrl = () => {

        //ulps
        let ulps = new URLSearchParams(window.location.search)
        // console.log('ulps', ulps, window.location.search, window.location.href)

        //kp
        let kp = {}
        ulps.forEach((v, k) => {
            // console.log(k, v)
            kp[k] = v
        })
        // console.log('kp', kp)

        return kp
    }


    //getTokenFromUrl
    let getTokenFromUrl = () => {

        //kp
        let kp = parseUrl()
        // console.log('kp', kp)

        //token
        let token = get(kp, 'token', '')
        // console.log('token', token)

        return token
    }


    //getToken
    let getToken = () => {
        let token = ''
        if (!isestr(token)) {
            token = getTokenFromUrl()
            // console.log('getTokenFromUrl', token)
        }
        if (!isestr(token)) {
            token = localStorage.getItem(keyToken(site)) //[localStorage:token]
            // console.log('localStorage.getItem', token)
        }
        return token
    }


    //getValue, 鍵以字面比對, 含「.」「[」者不視為路徑; 專案名稱固定為建構時者, 不隨全域參數物件之就地改寫而變
    let getValue = (key) => {
        let value = key === 'site' ? site : get(conf, [key], '')
        return value
    }


    //getUrl, 各佔位之全部出現處皆以字面取代(值內之$&等不展開), token為外部輸入故編碼後才併入網址
    let getUrl = (key) => {
        let token = encodeURIComponent(getToken())
        let origin = getValue('origin')
        let originNoPort = getValue('originNoPort')
        let base = getValue('base')
        let baseNoPort = getValue('baseNoPort')
        let url = getValue(key)
        if (!isstr(url)) {
            throw new TypeError('invalid url template: must be a string')
        }
        url = replace(url, '{token}', token)
        url = replace(url, '{origin}', `${origin}`)
        url = replace(url, '{originNoPort}', `${originNoPort}`)
        url = replace(url, '{base}', `${base}`)
        url = replace(url, '{baseNoPort}', `${baseNoPort}`)
        return url
    }

    //getApiCore
    let getApiCore = async(url) => {
        let errTemp = null

        //httpGet
        let r
        await httpGet(url)
            .then((res) => {
                r = res.data
                // console.log('getApi then', r)
            })
            .catch((err) => {
                // console.log('getApi catch', err)
                errTemp = err.toString()
            })

        //check
        if (errTemp !== null) {
            return Promise.reject(errTemp)
        }

        return r
    }

    //getApi
    let getApi = async(path) => {

        //check
        if (!isestr(path)) {
            return Promise.reject('invalid path: must be a non-empty string')
        }

        //urlBase
        let urlBase = getValue('base')
        // console.log('getApi urlBase', urlBase)

        //url
        let url = `${urlBase}${apiName}/${path}`
        // console.log('getApi url', url)

        //getApiCore
        let r = getApiCore(url)

        return r
    }


    //login
    let login = async (opt = {}) => {

        //rd
        let rd = getOptReader('w-ui-loginout login', opt, { keys: ['afterGetUser', 'afterLogin', 'loginError', 'loginSuccess'] })

        //afterGetUser
        let afterGetUser = rd('afterGetUser', null, isfun, 'a function')

        //afterLogin
        let afterLogin = rd('afterLogin', null, isfun, 'a function')

        //loginError
        let loginError = rd('loginError', null, isfun, 'a function')

        //loginSuccess
        let loginSuccess = rd('loginSuccess', null, isfun, 'a function')

        //epoch, 本次登入之世代
        let epoch = nextEpoch(session)

        //doing, 本次登入: token為所用之令牌(等待連線動畫後才取得並填入), tokenKept為取得前由登出留下之令牌(見keepToken), tokensOut為期間各登出所登出之令牌
        let doing = { token: '', tokenKept: '', tokensOut: new Set() }
        session.logins.add(doing)

        //isSuperseded, 本次登入開始後是否另有登入或登出, 或較早開始之登出已登出本次所用之令牌(不論其完成於本次取得令牌之前或之後), 有者本次不論成敗皆不得改動令牌
        let isSuperseded = () => {
            return session.epoch !== epoch || doing.tokensOut.has(doing.token)
        }
        let errSuperseded = {
            text: '登入已被後續之登入或登出取代',
            msg: 'login superseded',
        }

        async function core() {
            let errTemp = null

            //delay, 等待連線動畫展示
            await delay(timeWaitAnimation)

            //token
            let token = ''
            if (!isestr(token)) {
                token = getTokenFromUrl()
                // console.log('getTokenFromUrl', token)
            }
            if (!isestr(token)) {
                token = localStorage.getItem(keyToken(site)) //[localStorage:token]
                // console.log('localStorage.getItem', token)
            }
            if (!isestr(token)) {
                token = doing.tokenKept //等待期間已由較早開始之登出清除者, 視同清除前已取得
            }

            //dev, 開發模式取不到令牌者改用defToken
            let dev = isDev()
            if (dev && !isestr(token)) {
                // console.log('use defToken', defToken)
                token = defToken
            }
            // console.log('token', token)

            //save, 於檢查前記下, 較早開始之登出已登出同一令牌者始得比對
            doing.token = token

            //check, 開發模式之'error'視為無效令牌, 供測試無效令牌情況
            if (!isestr(token) || (dev && token === 'error')) {
                errTemp = {
                    text: '登入時無效令牌',
                    msg: 'invalid token',
                }
                return Promise.reject(errTemp)
            }

            //callApi, token為外部輸入故編碼後才併入網址
            let callApi = null
            if (isestr(urlForVerify)) {
                callApi = getApiCore(addToken(urlForVerify, token))
            }
            else {
                callApi = getApi(addToken(apiNameForVerify, token))
            }
            let data = await callApi
                .catch((err) => {
                    errTemp = {
                        text: '登入時無法連線',
                        msg: err,
                    }
                })
            // console.log(apiNameForVerify, 'data', data, 'errTemp', errTemp)

            //check
            if (errTemp !== null) {
                return Promise.reject(errTemp)
            }

            //check, 內容為權限提供, 格式用pm2resolve轉, 故提取state進行判斷
            let stateVerify = get(data, 'state')
            if (stateVerify === 'error') {
                errTemp = {
                    text: '登入時驗證失敗',
                    msg: get(data, 'msg'),
                }
                return Promise.reject(errTemp)
            }

            //user, 只認state為success者, 其餘(含沒有state者)皆視為沒有使用者資訊
            let user = stateVerify === 'success' ? get(data, 'msg') : null
            // console.log('user', user)

            //check
            if (!iseobj(user)) {
                errTemp = {
                    text: '登入時無法取得使用者資訊',
                    msg: 'invalid user',
                }
                return Promise.reject(errTemp)
            }

            //check, 已被取代者不執行afterGetUser
            if (isSuperseded()) {
                return Promise.reject(errSuperseded)
            }

            //afterGetUser
            if (isfun(afterGetUser)) {
                let r = afterGetUser(user)
                if (isWait(r)) {
                    r = await r
                }
            }

            return {
                token,
                user,
            }
        }

        //accdata
        let state
        let data
        await core()
            .then((res) => {
                state = true
                data = res
            })
            .catch((err) => {
                state = false
                data = toErr(err, '登入時發生例外') //流程中之非預期例外(含afterGetUser拋錯)包成{text,msg}
            })

        //finish
        session.logins.delete(doing)

        //save or clear userToken
        if (isSuperseded()) {
            state = false
            data = errSuperseded
        }
        else if (state) {
            let err = setToken(data.token)
            if (err !== null) { //無法寫入者視為登入失敗, 並清除原有之令牌
                state = false
                data = toErr(err, '登入時發生例外')
                setToken('')
            }
        }
        else {
            setToken('') //無法清除者仍以原錯誤回報
        }

        //accdata
        let accdata = {
            state,
            data,
        }
        // console.log('accdata', accdata)

        //afterLogin
        if (isfun(afterLogin)) {
            let r = afterLogin(accdata)
            if (isWait(r)) {
                r = await r
            }
        }

        //loginSuccess, loginError
        if (state) {
            if (isfun(loginSuccess)) {
                let r = loginSuccess(data)
                if (isWait(r)) {
                    r = await r
                }
            }
        }
        else {
            if (isfun(loginError)) {
                let r = loginError(data)
                if (isWait(r)) {
                    r = await r
                }
            }
        }

        return accdata
    }


    //detect
    let detect = async (opt = {}) => {

        //rd
        let rd = getOptReader('w-ui-loginout detect', opt, { keys: ['timePeriod', 'timeErrorTolerant', 'procCheckToken', 'procLogout', 'procError', 'procRecover'] })

        //timePeriod, 輪循週期(ms)
        let timePeriod = rd.int('timePeriod', 2000, { use: 'timer', min: 1 }, 'an integer from 1 to 2147483647')

        //timeErrorTolerant, 暫時無法檢查令牌時之容許時間(ms), 0代表不容許; 只用於比較經過時間, 不作為計時器之延遲
        let timeErrorTolerant = rd.int('timeErrorTolerant', 0, { min: 0 }, 'a non-negative integer')

        //procCheckToken
        let procCheckToken = rd('procCheckToken', null, isfun, 'a function')

        //procLogout
        let procLogout = rd('procLogout', null, isfun, 'a function')

        //procError
        let procError = rd('procError', null, isfun, 'a function')

        //procRecover
        let procRecover = rd('procRecover', null, isfun, 'a function')

        //urlCheckToken
        let urlCheckToken = ''
        try {
            urlCheckToken = getUrl('checkToken')
        }
        catch (err) {
            return Promise.reject(toErr(err, '驗證令牌時發生例外'))
        }

        //check, 未設定checkToken網址即不啟動偵測(與logout之網址檢查對稱), 進行中之偵測不受影響
        if (!isUrl(urlCheckToken)) {
            return Promise.reject({
                text: '無法取得驗證令牌用設定資訊',
                msg: 'invalid urlCheckToken',
            })
        }

        //stop, 同一實例同時只有一個偵測, 新呼叫取代本實例進行中之偵測
        if (session.detects.has(conf)) {
            session.detects.get(conf).stop()
        }

        //poller, 本次偵測, stop可重複呼叫, 停止後不再發出新請求, 進行中之一輪完成時亦不再呼叫回呼
        let poller = {
            stopped: false,
            timer: null,
        }
        poller.stop = () => {
            poller.stopped = true
            clearInterval(poller.timer)
            if (session.detects.get(conf) === poller) {
                session.detects.delete(conf)
            }
        }
        session.detects.set(conf, poller)

        //getTime, 單調時鐘(ms), 不受系統校時影響
        let getTime = getTimeHp()

        let locking = false //前一輪尚未結束
        let waiting = false //該輪正在等檢查令牌之請求
        let replied = false //該輪已得到明確之錯誤回覆(無從得知者以外)
        let interrupted = false //已通知procError而尚未恢復
        let errLast = null //最近一次請求失敗之錯誤, 得到2xx即清除; 容許中斷時, 該輪已得到明確之錯誤回覆者維持為該回覆
        let tTick = getTime() //計時器最近一次觸發之時刻
        let visTick = isPageVisible() //計時器最近一次觸發時頁面是否可見
        let nTick = 0 //計時器已觸發之次數
        let nTickDefer = null //本次中斷延後判定到時之觸發序號, 於該次觸發(含)之前不判定到時, null代表尚未延後過
        let tDefer = 0 //記錄延後之時刻, 自此未滿一個週期者亦不判定到時(停頓後計時器先補觸發一次, 下一次仍落在原時間格點, 可能不足一個週期), 只於nTickDefer非null時使用
        let timeUsed = null //本次中斷累計至計時器最近一次觸發之已用時間(ms), null代表目前可得知

        //measure, 量測現在距計時器最近一次觸發之間隔gap、該間隔是否照計counted與本次中斷之已用時間used(ms); 間隔超過週期加餘裕者代表頁面曾停頓, 只計一個週期, 仍計一個週期使反覆停頓之頁面亦能到時
        let measure = () => {
            let t = getTime()
            let visible = isPageVisible()
            let gap = t - tTick
            let margin = visTick && visible ? SUSPEND_MARGIN_VISIBLE : SUSPEND_MARGIN
            let counted = gap <= timePeriod + margin
            let used = timeUsed + (counted ? gap : timePeriod)
            return { t, visible, gap, counted, used }
        }

        //defer, 記錄延後判定到時至觸發序號n(含): 已達容許時間而間隔大於兩個週期者(背景分頁, 或分不出來之短暫停頓), 在途請求可能已有回應而未及處理或網路尚未接回, 每次中斷至多一次
        let defer = ({ t, gap, used }, n) => {
            if (nTickDefer === null && used >= timeErrorTolerant && gap > timePeriod * 2) {
                nTickDefer = n
                tDefer = t
            }
        }

        //isExpired, 判定是否已達容許時間且不在延後期間, 只讀不記
        let isExpired = ({ t, used }) => {
            return used >= timeErrorTolerant && (nTickDefer === null || (nTick > nTickDefer && t - tDefer >= timePeriod))
        }

        //getErrLast, 取最後一次之錯誤, 請求一直懸置而沒有錯誤者視為網路錯誤
        let getErrLast = () => {
            if (errLast !== null) {
                return errLast
            }
            return {
                text: '驗證令牌時遭遇錯誤',
                msg: new Error('Network Error'),
            }
        }

        //finish, 偵測失敗即停止, 再通知procLogout; 已停止者不再呼叫任何回呼
        let finish = (err) => {
            if (poller.stopped) {
                return
            }
            poller.stop()
            notify(procLogout, toErr(err, '驗證令牌時發生例外')) //流程中之非預期例外(含procCheckToken拋錯)包成{text,msg}
        }

        //interrupt, 通知中斷, 每次中斷只通知一次; 該輪已得明確之錯誤回覆者不屬中斷
        let interrupt = (err) => {
            if (interrupted || replied) {
                return
            }
            interrupted = true
            notify(procError, err)
        }

        //expire, 容許時間已到而未恢復, 以最後一次之錯誤結束
        let expire = () => {
            let err = getErrLast()
            interrupt(err)
            finish(err)
        }

        //checkLs, 檢查localStorage內之令牌是否存在, 回傳null代表存在, 已清除者回傳錯誤{text,msg}
        let checkLs = () => {
            let token = localStorage.getItem(keyToken(site)) //[localStorage:token]
            // console.log('localStorage.getItem', token)
            if (!isestr(token)) {
                return {
                    text: '令牌已清除',
                    msg: 'invalid token',
                }
            }
            return null
        }

        //checkTokenCore
        let checkTokenCore = async() => {
            let errTemp = null

            //httpGet
            let res = await httpGet(urlCheckToken)
                .catch((err) => {
                    // console.log('urlLogOut catch', err)
                    errTemp = {
                        text: '驗證令牌時遭遇錯誤',
                        msg: err,
                    }
                    let known = !isUnknown(errTemp)
                    if (known || !replied) {
                        errLast = errTemp
                    }
                    if (known) {
                        replied = true
                    }
                })

            //check
            if (errTemp !== null) {
                return Promise.reject(errTemp)
            }

            return res
        }

        //checkToken
        let checkToken = async() => {

            //fun
            let fun = pmConvertResolve(checkTokenCore)

            //sendPkg
            let r = await fun()

            let n = 0
            while (r.state === 'error') {
                n += 1
                if (n > retry || poller.stopped) {
                    break
                }
                r = await fun()
            }

            if (r.state === 'success') {
                return r.msg
            }
            else {
                return Promise.reject(r.msg)
            }
        }

        //core, 執行一輪檢查
        let core = async() => {
            locking = true
            replied = false

            //checkLs, 輪循確認ls內token是否存在
            let errTemp = checkLs()
            if (errTemp !== null) {
                return Promise.reject(errTemp)
            }

            //checkToken, 請求送出後至得到回應前皆屬無從得知, 由本次觸發起累計, 前一輪已無從得知者接續累計
            if (timeUsed === null) {
                timeUsed = 0
                nTickDefer = null
            }
            waiting = true
            let res = await checkToken()
                .catch((err) => {
                    errTemp = replied && timeErrorTolerant > 0 ? errLast : err //容許中斷時, 該輪已得到明確之錯誤回覆者以該回覆通知
                })
            waiting = false

            //check, 已停止者不再呼叫任何回呼
            if (poller.stopped) {
                return
            }

            //check, 無從得知令牌是否有效且未達容許時間者, 留待下一週期再檢查
            if (errTemp !== null && timeErrorTolerant > 0 && !replied) {
                let m = measure()
                defer(m, m.counted ? nTick + 1 : nTick) //失敗先於計時器處理者, 照計之間隔延後至跨過該間隔之觸發; 已判為停頓者已少計, 只略過當下
                if (isExpired(m)) {
                    expire()
                    return
                }
                locking = false
                interrupt(errTemp)
                return
            }

            //check
            if (errTemp !== null) {
                return Promise.reject(errTemp)
            }

            //得到2xx即不屬無從得知
            timeUsed = null
            errLast = null

            //procCheckToken
            if (isfun(procCheckToken)) {
                let r = procCheckToken(res)
                if (isWait(r)) {
                    r = await r
                }
                if (poller.stopped) {
                    return
                }
                if (!r) {
                    errTemp = {
                        text: '驗證令牌失敗',
                        msg: res,
                    }
                }
            }

            //check
            if (errTemp !== null) {
                return Promise.reject(errTemp)
            }

            locking = false

            //procRecover, 該輪全部通過才算恢復
            if (interrupted) {
                interrupted = false
                notify(procRecover)
            }

        }

        //tick, 每個週期執行一次: 前一輪已結束者執行新的一輪; 前一輪未結束者不重疊執行, 但容許中斷時仍檢查令牌已否清除與容許時間已否到達, 不等該請求結束
        let tick = async() => {
            let m = measure()
            tTick = m.t
            visTick = m.visible
            nTick += 1
            if (timeUsed !== null) {
                timeUsed = m.used
                if (m.counted || waiting) { //已判為停頓者已少計, 只有請求在途者才延後
                    defer(m, nTick)
                }
            }

            //core
            if (!locking) {
                return core()
            }

            //check
            if (timeErrorTolerant === 0) {
                return
            }

            //checkLs
            let errTemp = checkLs()
            if (errTemp !== null) {
                return Promise.reject(errTemp)
            }

            //check, 已得到回應而在等procCheckToken者不屬無從得知
            if (!waiting) {
                return
            }

            //expire
            if (isExpired(m)) {
                expire()
                return
            }

            //interrupt, 該輪之請求已有失敗而重試仍懸置, 或一直沒有回應而已用時間達容許時間之一半
            if (errLast !== null || m.used * 2 >= timeErrorTolerant) {
                interrupt(getErrLast())
            }

        }

        //setInterval
        poller.timer = setInterval(() => {
            tick()
                .catch(finish)
        }, timePeriod)

        return poller.stop
    }


    //requesting, 尚未完成之登出請求{url,pm}
    let requesting = null


    //requestLogout, 送出登出請求, 同一網址之請求尚未完成者共用之, 不重複送出
    let requestLogout = (url) => {
        if (requesting === null || requesting.url !== url) {
            let o = {
                url,
                pm: httpGet(url),
            }
            let done = () => {
                if (requesting === o) {
                    requesting = null
                }
            }
            o.pm.then(done, done)
            requesting = o
        }
        return requesting.pm
    }


    //logout
    let logout = async (opt = {}) => {

        //rd
        let rd = getOptReader('w-ui-loginout logout', opt, { keys: ['procLogout', 'afterLogout', 'logoutError', 'logoutSuccess'] })

        //procLogout
        let procLogout = rd('procLogout', null, isfun, 'a function')

        //afterLogout
        let afterLogout = rd('afterLogout', null, isfun, 'a function')

        //logoutError
        let logoutError = rd('logoutError', null, isfun, 'a function')

        //logoutSuccess
        let logoutSuccess = rd('logoutSuccess', null, isfun, 'a function')

        //epoch, 本次登出之世代, 自此尚未完成之登入皆不生效
        let epoch = nextEpoch(session)

        //stop, 登出即停止同一專案全部實例進行中之偵測(於發請求前, 不論登出成敗)
        session.detects.forEach((v) => {
            v.stop()
        })

        //token, 所登出之令牌
        let token = null

        async function core() {
            let errTemp = null

            //token
            token = getToken()

            //check
            if (!isestr(token)) {
                errTemp = {
                    text: '無法取得登出用token',
                    msg: 'invalid token',
                }
                return Promise.reject(errTemp)
            }

            //urlLogOut
            let urlLogOut = getUrl('logOut')
            if (!isUrl(urlLogOut)) {
                errTemp = {
                    text: '無法取得登出用設定資訊',
                    msg: 'invalid urlLogOut',
                }
                return Promise.reject(errTemp)
            }

            //requestLogout
            let res = await requestLogout(urlLogOut)
                .catch((err) => {
                    // console.log('urlLogOut catch', err)
                    errTemp = {
                        text: '登出時遭遇錯誤',
                        msg: err,
                    }
                })

            //check
            if (errTemp !== null) {
                return Promise.reject(errTemp)
            }

            //procLogout
            if (isfun(procLogout)) {
                let r = procLogout(res)
                if (isWait(r)) {
                    r = await r
                }
                if (!r) {
                    errTemp = {
                        text: '登出失敗',
                        msg: res,
                    }
                }
            }

            //check
            if (errTemp !== null) {
                return Promise.reject(errTemp)
            }

            return {
                token,
            }
        }

        //accdata
        let state
        let data
        await core()
            .then((res) => {
                state = true
                data = res

            })
            .catch((err) => {
                state = false
                data = toErr(err, '登出時發生例外') //流程中之非預期例外(含procLogout拋錯)包成{text,msg}

            })

        //tokensOut, 尚未完成之登入皆記下所登出之令牌, 以同一令牌登入者不生效(尚未取得令牌者於取得後比對); 以其他令牌登入者不受影響, 其完成時自行寫入
        if (isestr(token)) {
            session.logins.forEach((v) => {
                v.tokensOut.add(token)
            })
        }

        //clear userToken, 登出期間已另以其他令牌登入成功者不清除
        if (session.epochSaved < epoch || session.tokenSaved === token) {
            keepToken()
            let err = setToken('')
            if (state && err !== null) { //無法清除者視為登出失敗, 原已失敗者保留原錯誤
                state = false
                data = toErr(err, '登出時發生例外')
            }
        }

        //accdata
        let accdata = {
            state,
            data,
        }

        //afterLogout
        if (isfun(afterLogout)) {
            let r = afterLogout(accdata)
            if (isWait(r)) {
                r = await r
            }
        }

        //logoutSuccess, logoutError
        if (state) {
            if (isfun(logoutSuccess)) {
                let r = logoutSuccess(data)
                if (isWait(r)) {
                    r = await r
                }
            }
        }
        else {
            if (isfun(logoutError)) {
                let r = logoutError(data)
                if (isWait(r)) {
                    r = await r
                }
            }
        }

        return accdata
    }


    //r
    let r = {
        parseUrl,
        getTokenFromUrl,
        getToken,
        getValue,
        getUrl,
        getApi,
        login,
        detect,
        logout,
    }


    return r
}


export default WUiLoginout
