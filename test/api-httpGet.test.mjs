import assert from 'assert'
import http from 'http'
import net from 'net'
import path from 'path'
import { pathToFileURL } from 'url'
import { fdSrcAbs } from './tools/srcDir.mjs'


//getRefusedPort, 取得確實拒絕連線之埠: 以listen(0)由作業系統配發一個埠後立刻關閉, 再連線確認為ECONNREFUSED(連到他人或逾時者換下一個, 最多3次, 仍無則拋錯)
async function getRefusedPort() {
    let probe = (p) => {
        return new Promise((resolve) => {
            let s = net.connect({ host: '127.0.0.1', port: p })
            s.setTimeout(5000, () => {
                s.destroy()
                resolve('timeout')
            })
            s.once('connect', () => {
                s.destroy()
                resolve('connected')
            })
            s.once('error', (err) => {
                resolve(err.code)
            })
        })
    }
    let codes = []
    for (let i = 0; i < 3; i++) {
        let srv = http.createServer()
        await new Promise((resolve, reject) => {
            srv.once('error', reject)
            srv.listen(0, '127.0.0.1', resolve)
        })
        let p = srv.address().port
        await new Promise((resolve) => srv.close(resolve))
        let code = await probe(p)
        if (code === 'ECONNREFUSED') {
            return p
        }
        codes.push(code)
    }
    throw new Error(`無法取得拒絕連線之埠: ${codes.join(',')}`)
}


//api-httpGet: 以Node內建fetch直打本地假伺服器, 驗證httpGet之語意
//斷言對應規則帳本(sgud/rule/rulebook_flow.md)之R5①–⑧
describe('api-httpGet', function() {

    //埠皆由作業系統配發(listen(0)): port為假伺服器之實際埠(before取得); 拒絕連線埠於H6使用前才取得(縮短取得與使用之間隔)
    let port = null
    let base = ''
    let server = null
    let sockets = new Set()
    let lastAccept = ''
    let httpGet = null

    before(async function() {
        let m = await import(pathToFileURL(path.join(fdSrcAbs(), 'httpGet.mjs')).href)
        httpGet = m.default
        server = http.createServer((req, res) => {
            let p = new URL(req.url, base).pathname
            lastAccept = req.headers.accept || ''
            if (p === '/json') {
                res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'X-Probe': 'A' })
                return res.end(JSON.stringify({ state: 'success', msg: { a: 1 } }))
            }
            if (p === '/text') {
                res.writeHead(200, { 'Content-Type': 'text/plain' })
                return res.end('hello')
            }
            if (p === '/empty') {
                res.writeHead(200, { 'Content-Type': 'text/plain' })
                return res.end('')
            }
            if (p === '/nocontent') {
                res.writeHead(204)
                return res.end()
            }
            if (p === '/e404') {
                res.writeHead(404, { 'Content-Type': 'application/json' })
                return res.end(JSON.stringify({ state: 'error', msg: 'not found' }))
            }
            if (p === '/e500') {
                res.writeHead(500, { 'Content-Type': 'text/plain' })
                return res.end('Internal Server Error')
            }
            if (p === '/redirect') {
                res.writeHead(302, { 'Location': '/json' })
                return res.end()
            }
            if (p === '/destroy') {
                return res.socket.destroy()
            }
            if (p === '/hang') {
                return //不回應
            }
            if (p === '/s299' || p === '/s300') {
                res.writeHead(Number(p.slice(2)), { 'Content-Type': 'text/plain' })
                return res.end('edge')
            }
            if (p === '/cut200' || p === '/cut401') {
                res.writeHead(Number(p.slice(4)), { 'Content-Type': 'application/json', 'Content-Length': 1000, 'X-Probe': 'A' })
                return res.write('{"state":') //只送出部分本文, 由測試於收到標頭後中斷連線
            }
            res.writeHead(404)
            res.end()
        })
        server.on('connection', (s) => {
            sockets.add(s)
            s.on('close', () => sockets.delete(s))
        })
        await new Promise((resolve, reject) => {
            server.once('error', reject)
            server.listen(0, '127.0.0.1', resolve)
        })
        port = server.address().port
        base = `http://127.0.0.1:${port}`
        console.log(`[api-httpGet] [e2e-port] 實際埠 ${port}(作業系統配發)`)
    })

    after(async function() {
        for (let s of sockets) {
            s.destroy()
        }
        await new Promise((resolve) => server.close(resolve))
    })

    //noUrl, 錯誤之message與屬性不得含網址(R5⑦)
    let noUrl = (err, url) => {
        let s = JSON.stringify({ message: err.message, props: err })
        assert.ok(!s.includes(url) && !s.includes('token=') && !s.includes(String(port)), s)
    }

    it('H1 2xx之JSON: resolve{data(已解析),status,statusText,headers(小寫鍵)}', async function() {
        let r = await httpGet(`${base}/json?token=abc`)
        assert.deepStrictEqual(Object.keys(r).sort(), ['data', 'headers', 'status', 'statusText'])
        assert.deepStrictEqual(r.data, { state: 'success', msg: { a: 1 } })
        assert.strictEqual(r.status, 200)
        assert.strictEqual(r.statusText, 'OK')
        assert.strictEqual(r.headers['content-type'], 'application/json; charset=utf-8')
        assert.strictEqual(r.headers['x-probe'], 'A')
    })

    it('H2 非JSON本文: data為原字串', async function() {
        let r = await httpGet(`${base}/text`)
        assert.strictEqual(r.data, 'hello')
    })

    it('H3 空本文與204: data為空字串', async function() {
        assert.strictEqual((await httpGet(`${base}/empty`)).data, '')
        let r = await httpGet(`${base}/nocontent`)
        assert.strictEqual(r.status, 204)
        assert.strictEqual(r.data, '')
    })

    it('H4 只發GET且Accept同原axios', async function() {
        await httpGet(`${base}/text`)
        assert.strictEqual(lastAccept, 'application/json, text/plain, */*')
    })

    it('H5 非2xx: reject一般Error, message同axios格式, 帶status與response, 不含網址', async function() {
        let url = `${base}/e404?token=secret`
        let err = await httpGet(url).then(() => null, (e) => e)
        assert.ok(err instanceof Error)
        assert.strictEqual(err.constructor, Error)
        assert.strictEqual(err.name, 'Error')
        assert.strictEqual(err.message, 'Request failed with status code 404')
        assert.strictEqual(err.status, 404)
        assert.strictEqual(err.response.status, 404)
        assert.deepStrictEqual(err.response.data, { state: 'error', msg: 'not found' })
        assert.strictEqual(String(err), 'Error: Request failed with status code 404')
        noUrl({ message: err.message, status: err.status }, url)

        let err5 = await httpGet(`${base}/e500`).then(() => null, (e) => e)
        assert.strictEqual(err5.message, 'Request failed with status code 500')
        assert.strictEqual(err5.response.data, 'Internal Server Error')
    })

    it('H6 連線中斷、拒絕連線、網址無法解析: reject一般Error(Network Error), 不附原始錯誤、不含網址', async function() {
        let portRefused = await getRefusedPort() //作業系統配發後已關閉且連線確認為ECONNREFUSED之埠
        console.log(`[api-httpGet] [e2e-port] 拒絕連線埠 ${portRefused}(作業系統配發後已關閉, 連線確認為ECONNREFUSED)`)
        let urls = [
            `${base}/destroy?token=secret`,
            `http://127.0.0.1:${portRefused}/x?token=secret`,
            'http://[bad?token=secret',
        ]
        for (let url of urls) {
            let err = await httpGet(url).then(() => null, (e) => e)
            assert.ok(err instanceof Error, url)
            assert.strictEqual(err.constructor, Error)
            assert.strictEqual(err.message, 'Network Error')
            assert.strictEqual(err.cause, undefined)
            assert.deepStrictEqual(Object.keys(err), [])
            noUrl(err, url)
        }
    })

    it('H7 轉址: 依瀏覽器預設跟隨至最終回應', async function() {
        let r = await httpGet(`${base}/redirect`)
        assert.strictEqual(r.status, 200)
        assert.deepStrictEqual(r.data, { state: 'success', msg: { a: 1 } })
    })

    it('H9 收到標頭後本文中斷: 非2xx者仍以狀態碼reject(本文視為空字串), 2xx者為Network Error', async function() {
        let fetchReal = globalThis.fetch
        let n = 0

        //收到標頭後才中斷連線, 使中斷確實發生於讀取本文時
        globalThis.fetch = async (...args) => {
            let res = await fetchReal(...args)
            n += 1
            for (let s of sockets) {
                s.destroy()
            }
            return res
        }
        try {
            let url = `${base}/cut401?token=secret`
            let err = await httpGet(url).then(() => null, (e) => e)
            assert.strictEqual(n, 1)
            assert.strictEqual(err.message, 'Request failed with status code 401')
            assert.strictEqual(err.status, 401)
            assert.strictEqual(err.response.status, 401)
            assert.strictEqual(err.response.data, '')
            assert.strictEqual(err.response.headers['x-probe'], 'A')
            assert.strictEqual(err.cause, undefined)
            noUrl(err, url)

            url = `${base}/cut200?token=secret`
            err = await httpGet(url).then(() => null, (e) => e)
            assert.strictEqual(n, 2)
            assert.strictEqual(err.message, 'Network Error')
            assert.deepStrictEqual(Object.keys(err), [])
            noUrl(err, url)
        }
        finally {
            globalThis.fetch = fetchReal
        }
    })

    it('H10 成功之範圍為200至299: 299為resolve, 300為reject且帶status', async function() {
        let r = await httpGet(`${base}/s299`)
        assert.strictEqual(r.status, 299)
        assert.strictEqual(r.data, 'edge')
        let err = await httpGet(`${base}/s300`).then(() => null, (e) => e)
        assert.ok(err instanceof Error)
        assert.strictEqual(err.message, 'Request failed with status code 300')
        assert.strictEqual(err.status, 300)
        assert.strictEqual(err.response.data, 'edge')
    })

    it('H8 不設逾時: 伺服器不回應時於觀察窗內維持懸置', async function() {
        let settled = false
        let pm = httpGet(`${base}/hang`).then(() => {
            settled = true
        }, () => {
            settled = true
        })
        //負向觀察窗
        await new Promise((resolve) => setTimeout(resolve, 3000))
        assert.strictEqual(settled, false)

        //收尾: 斷線使其結束
        for (let s of sockets) {
            s.destroy()
        }
        await pm
    })

})
