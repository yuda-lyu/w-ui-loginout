import assert from 'assert/strict'
import { setupE2e, readEvents, waitEvent, evsOf, getLSToken } from './tools/e2eHelpers.mjs'
import { pollUntil } from './tools/e2eLib.mjs'


//e2e-detectTolerant: 登入後之偵測於伺服器短暫中斷時之行為(timeErrorTolerant、procError、procRecover)
//時間以頁面之假時鐘推進(不等待真實時間), 請求仍實際送往假伺服器; N10、N10b、N10c須由瀏覽器真的擋住頁面, 用真實時間
//斷言對應規則帳本(sgud/rule/rulebook_flow.md)之R19
describe('e2e-detectTolerant', function() {

    let env = setupE2e({ name: 'e2e-detectTolerant' })

    let PERIOD = 60 * 1000
    let TOL = 5 * PERIOD

    let pAll = { logOut: '{origin}/sso/api/logout?token={token}', checkToken: '{origin}/sso/api/checkToken?token={token}' }

    //arrived, 伺服器收到之檢查請求數; 只用於判斷請求已送達: 沿用中之連線被中斷時, 瀏覽器之網路層會自行重送一次, 伺服器收到之數可能多於頁面發出者
    let arrived = () => {
        return env.srv.getLog().filter((v) => v.path === '/sso/api/checkToken').length
    }

    //sent, 頁面發出之檢查請求(每次fetch一筆)
    let sent = []

    let count = async (page, name) => {
        return evsOf(await readEvents(page), name).length
    }

    //openDetect, 安裝假時鐘後登入並啟動偵測, 再跳至半個週期後停住時鐘(目標時刻須晚於停住當下, 故留半個週期之餘裕); 停住前不會有任何一輪, 其後每推進一個週期恰觸發一次
    let openDetect = async (detect = {}, cfg = {}) => {
        sent = []
        let r = await env.openApp({
            token: 'good',
            cfg: { wopt: { params: pAll, retry: 0 }, detect: { timePeriod: PERIOD, timeErrorTolerant: TOL, ...detect }, ...cfg },
            beforeGoto: async (page) => {
                page.on('request', (req) => {
                    if (new URL(req.url()).pathname === '/sso/api/checkToken') {
                        sent.push(req.url())
                    }
                })
                await page.clock.install()
            },
        })
        await waitEvent(r.page, 'detect.started')
        await r.page.clock.pauseAt(evsOf(await readEvents(r.page), 'detect.started')[0].t + PERIOD / 2)
        assert.equal(sent.length, 0)
        return r
    }

    //round, 推進一個週期並等該輪之事件出現
    let round = async (page, name) => {
        let n = await count(page, name)
        await page.clock.runFor(PERIOD)
        await waitEvent(page, name, { count: n + 1 })
    }

    //runUntil, 逐週期推進至出現指定事件
    let runUntil = async (page, name) => {
        await pollUntil(`出現${name}`, async () => {
            if (await count(page, name) > 0) {
                return true
            }
            await page.clock.runFor(PERIOD)
            return false
        }, { timeout: 30000, interval: 50 })
    }

    it('N1 中斷短於容許時間後恢復: 依序呼叫procError與procRecover各一次, 不呼叫procLogout, 其後仍持續檢查', async function() {
        let { page } = await openDetect()
        await round(page, 'detect.procCheckToken')
        env.srv.setMode({ checkToken: 'neterr' })
        await round(page, 'detect.procError')
        env.srv.setMode({ checkToken: 'ok' })
        await round(page, 'detect.procRecover')
        await round(page, 'detect.procCheckToken')
        await round(page, 'detect.procCheckToken')

        let evs = (await readEvents(page)).filter((v) => v.ev.startsWith('detect.proc'))
        assert.deepEqual(evs.map((v) => v.ev), ['detect.procCheckToken', 'detect.procError', 'detect.procCheckToken', 'detect.procRecover', 'detect.procCheckToken', 'detect.procCheckToken'])
        let e = evs[1].arg
        assert.deepEqual(Object.keys(e).sort(), ['msg', 'text'])
        assert.equal(e.text, '驗證令牌時遭遇錯誤')
        assert.equal(e.msg.message, 'Network Error')
        assert.equal(await getLSToken(page), 'good')
        assert.equal(sent.length, 5)
    })

    it('N2 中斷長於容許時間: 到時呼叫procLogout恰一次並停止檢查', async function() {
        let { page } = await openDetect()
        env.srv.setMode({ checkToken: 's503' })
        await round(page, 'detect.procError')
        await runUntil(page, 'detect.procLogout')

        let evs = await readEvents(page)
        let e = evsOf(evs, 'detect.procLogout')[0]
        assert.equal(e.arg.text, '驗證令牌時遭遇錯誤')
        assert.equal(e.arg.msg.status, 503)
        let ms = e.t - evsOf(evs, 'detect.procError')[0].t
        assert.ok(ms >= TOL && ms <= TOL + PERIOD, `ms=${ms}`)

        //停止後不再請求, 不再呼叫回呼
        let n = sent.length
        env.srv.setMode({ checkToken: 'ok' })
        await page.clock.runFor(TOL * 2)
        let evs2 = await readEvents(page)
        assert.equal(evs2.length, evs.length)
        assert.equal(sent.length, n)
    })

    it('N3 請求懸置: 已用時間達容許時間之一半即呼叫procError, 不等該請求結束, 到時呼叫procLogout恰一次, 期間只有一個請求', async function() {
        let { page } = await openDetect()
        env.srv.setMode({ checkToken: 'hang' })
        await page.clock.runFor(PERIOD)
        await pollUntil('檢查請求已送出', () => arrived() === 1, { timeout: 10000, interval: 50 })
        await page.clock.runFor(PERIOD * 2)
        assert.equal(await count(page, 'detect.procError'), 0)
        await page.clock.runFor(PERIOD) //已用3個週期, 容許時間為5個週期
        await waitEvent(page, 'detect.procError')
        await page.clock.runFor(PERIOD)
        assert.equal(await count(page, 'detect.procLogout'), 0)
        await page.clock.runFor(PERIOD)
        await waitEvent(page, 'detect.procLogout')
        await page.clock.runFor(TOL)
        let evs = await readEvents(page)
        assert.deepEqual(evs.map((v) => v.ev).filter((v) => v.startsWith('detect.proc')), ['detect.procError', 'detect.procLogout'])
        assert.equal(evsOf(evs, 'detect.procError')[0].arg.msg.message, 'Network Error')
        assert.equal(evsOf(evs, 'detect.procLogout')[0].arg.msg.message, 'Network Error')
        assert.equal(sent.length, 1)
    })

    it('N4 容許期間他分頁登出(請求懸置中): 下一週期即以令牌已清除通知', async function() {
        let { page, context } = await openDetect()
        env.srv.setMode({ checkToken: 'hang' })
        await page.clock.runFor(PERIOD)
        await pollUntil('檢查請求已送出', () => arrived() === 1, { timeout: 10000, interval: 50 })

        //使用者於同站另一分頁點登出
        let page2 = await context.newPage()
        await page2.goto(env.url({ cfg: { login: false, wopt: { params: pAll } } }))
        await page2.locator('#btnLogout').click()
        await waitEvent(page2, 'logout.return')

        await page.clock.runFor(PERIOD)
        await waitEvent(page, 'detect.procLogout')
        let evs = await readEvents(page)
        assert.deepEqual(evsOf(evs, 'detect.procLogout').map((v) => v.arg), [{ text: '令牌已清除', msg: 'invalid token' }])
        assert.equal(evsOf(evs, 'detect.procError').length, 0)
    })

    it('N5 容許期間伺服器回401: 立即呼叫procLogout, 不等容許時間', async function() {
        let { page } = await openDetect()
        env.srv.setMode({ checkToken: 'neterr' })
        await round(page, 'detect.procError')
        env.srv.setMode({ checkToken: 'e401' })
        await round(page, 'detect.procLogout')
        let evs = await readEvents(page)
        assert.equal(evsOf(evs, 'detect.procLogout')[0].arg.msg.status, 401)
        assert.equal(evsOf(evs, 'detect.procRecover').length, 0)
        assert.equal(sent.length, 2)
    })

    it('N6 未給timeErrorTolerant: 網路錯誤即呼叫procLogout, 不呼叫procError與procRecover', async function() {
        let { page } = await openDetect({ timeErrorTolerant: undefined })
        await round(page, 'detect.procCheckToken')
        env.srv.setMode({ checkToken: 'neterr' })
        await round(page, 'detect.procLogout')
        let evs = await readEvents(page)
        assert.equal(evsOf(evs, 'detect.procLogout')[0].arg.msg.message, 'Network Error')
        assert.equal(evsOf(evs, 'detect.procError').length + evsOf(evs, 'detect.procRecover').length, 0)
    })

    it('N7 中斷期間裝置睡眠: 喚醒後仍失敗不立即登出, 停頓不計入, 喚醒後接續累計', async function() {
        let { page } = await openDetect()
        env.srv.setMode({ checkToken: 'neterr' })
        let nFail = 0
        page.on('requestfailed', () => {
            nFail += 1
        })
        await round(page, 'detect.procError')
        await page.clock.runFor(PERIOD)
        await pollUntil('第2輪已失敗, 已用1個週期', () => nFail === 2, { timeout: 10000, interval: 50 })

        //睡眠1小時: 時鐘前進而計時器至多觸發一次
        let n = sent.length
        await page.clock.fastForward(3600 * 1000)
        let tWake = await page.evaluate(() => Date.now())
        await pollUntil('喚醒後已再檢查', () => sent.length === n + 1, { timeout: 10000, interval: 50 })
        await runUntil(page, 'detect.procLogout')
        let evs = await readEvents(page)
        let ms = evsOf(evs, 'detect.procLogout')[0].t - tWake
        assert.ok(ms >= TOL - PERIOD * 2 && ms < TOL - PERIOD, `ms=${ms}`) //含停頓之間隔只計一個週期, 喚醒當下已用2個週期; 重新起算者須再等整個容許時間
        assert.equal(evsOf(evs, 'detect.procError').length, 1)
        assert.equal(evsOf(evs, 'detect.procLogout').length, 1)
    })

    it('N8 容許期間點停止偵測: 其後不再請求, 不再呼叫任何回呼', async function() {
        let { page } = await openDetect()
        env.srv.setMode({ checkToken: 'neterr' })
        await round(page, 'detect.procError')
        await page.locator('#btnStopDetect').click()
        await waitEvent(page, 'detect.stopLast')
        let n = sent.length
        await page.clock.runFor(TOL * 2)
        let names = (await readEvents(page)).map((v) => v.ev).filter((v) => v.startsWith('detect.proc'))
        assert.deepEqual(names, ['detect.procError'])
        assert.equal(sent.length, n)
    })

    it('N9 容許期間點登出: 停止偵測並完成登出, 不呼叫procLogout與procRecover', async function() {
        let { page } = await openDetect()
        env.srv.setMode({ checkToken: 'neterr' })
        await round(page, 'detect.procError')
        env.srv.setMode({ checkToken: 'ok' })
        await page.locator('#btnLogout').click()
        await waitEvent(page, 'logout.return')
        await page.clock.runFor(TOL * 2)
        let names = (await readEvents(page)).map((v) => v.ev).filter((v) => v.startsWith('detect.proc'))
        assert.deepEqual(names, ['detect.procError'])
        assert.equal(await getLSToken(page), '')
        assert.equal(sent.length, 1)
    })

    //runDialog, 第3次檢查請求在途時以對話框擋住頁面msDialog毫秒(真實時間, 不裝假時鐘), 等到其後續檢查數次或已登出
    let runDialog = async ({ tol, msDialog }) => {
        env.srv.setMode({ checkToken: 'slow', slowMs: 100 }) //回應晚於對話框跳出
        let { page } = await env.openApp({
            token: 'good',
            cfg: { wopt: { params: pAll }, detect: { timePeriod: 200, timeErrorTolerant: tol } },
            beforeGoto: async (page) => {
                page.on('dialog', async (dialog) => {
                    await new Promise((resolve) => {
                        setTimeout(resolve, msDialog)
                    })
                    await dialog.accept()
                })
                await page.addInitScript(() => {
                    let fetchReal = window.fetch.bind(window)
                    let n = 0
                    window.fetch = (...args) => {
                        if (String(args[0]).includes('/api/checkToken')) {
                            n += 1
                            if (n === 3) {
                                setTimeout(() => {
                                    let t = performance.now()
                                    alert('dialog')
                                    window.msBlocked = performance.now() - t
                                }, 5)
                            }
                        }
                        return fetchReal(...args)
                    }
                })
            },
        })
        await pollUntil('對話框關閉後續檢查或已登出', async () => {
            let ms = await page.evaluate(() => window.msBlocked)
            return ms !== undefined && (await count(page, 'detect.procCheckToken') >= 6 || await count(page, 'detect.procLogout') > 0)
        }, { timeout: 60000, interval: 100 })
        let ms = await page.evaluate(() => window.msBlocked)
        return { page, ms }
    }

    it('N10 檢查請求在途時對話框擋住頁面長於容許時間而伺服器正常: 不登出, 關閉對話框後繼續檢查', async function() {
        let tol = 1000
        let { page, ms } = await runDialog({ tol, msDialog: 1500 })
        assert.ok(ms > tol, `ms=${ms}`) //前提: 頁面被擋住之時間長於容許時間
        assert.equal(await count(page, 'detect.procLogout'), 0)
        assert.equal(await getLSToken(page), 'good')
    })

    it('N10b 對話框擋住可見之頁面長於週期加5秒: 停頓不計入, 無任何通知', async function() {
        let { page, ms } = await runDialog({ tol: 3000, msDialog: 6500 })
        assert.ok(ms > 200 + 5000, `ms=${ms}`) //前提: 頁面被擋住之時間長於判定停頓之界線
        assert.equal(await count(page, 'detect.procError'), 0)
        assert.equal(await count(page, 'detect.procRecover'), 0)
        assert.equal(await count(page, 'detect.procLogout'), 0)
        assert.equal(await getLSToken(page), 'good')
    })

    it('N10c 分頁隱藏而該輪剛失敗時頁面停頓長於容許時間: 恢復後第一輪仍失敗不登出, 下一輪成功即呼叫procRecover', async function() {
        let tol = 1000
        let { page } = await env.openApp({
            token: 'good',
            cfg: { wopt: { params: pAll, retry: 0 }, detect: { timePeriod: 200, timeErrorTolerant: tol } },
            beforeGoto: async (page) => {
                page.on('dialog', async (dialog) => {
                    await new Promise((resolve) => {
                        setTimeout(resolve, 1500)
                    })
                    await dialog.accept()
                })
                await page.addInitScript(() => {
                    //無頭瀏覽器之分頁恆為可見, 故改寫visibilityState
                    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' })

                    //第3、4次檢查於頁面內以網路錯誤拒絕(兩輪只隔200毫秒, 由測試端切換伺服器來不及), 其餘送往伺服器
                    let fetchReal = window.fetch.bind(window)
                    let n = 0
                    window.fetch = (...args) => {
                        if (String(args[0]).includes('/api/checkToken')) {
                            n += 1
                            if (n === 3 || n === 4) {
                                return Promise.reject(new TypeError('Failed to fetch'))
                            }
                        }
                        return fetchReal(...args)
                    }

                    //procError寫入事件後隨即停頓: 於微任務內執行, 此時該輪已結束而下一次觸發尚未發生
                    let mo = new MutationObserver(() => {
                        let el = document.getElementById('ev')
                        if (el !== null && el.textContent.includes('"detect.procError"')) {
                            mo.disconnect()
                            let t = performance.now()
                            alert('dialog')
                            window.msBlocked = performance.now() - t
                            window.nAtBlock = n
                        }
                    })
                    mo.observe(document, { subtree: true, childList: true, characterData: true })
                })
            },
        })
        await pollUntil('停頓後已恢復或已登出', async () => {
            return await count(page, 'detect.procRecover') > 0 || await count(page, 'detect.procLogout') > 0
        }, { timeout: 60000, interval: 100 })
        let { ms, n } = await page.evaluate(() => ({ ms: window.msBlocked, n: window.nAtBlock }))
        assert.ok(ms > tol, `ms=${ms}`) //前提: 頁面被擋住之時間長於容許時間
        assert.equal(n, 3) //前提: 停頓時為第3輪失敗後之閒置
        assert.equal(await count(page, 'detect.procLogout'), 0)
        assert.equal(await count(page, 'detect.procError'), 1)
        assert.equal(await count(page, 'detect.procRecover'), 1)
        assert.equal(await getLSToken(page), 'good')
    })

})
