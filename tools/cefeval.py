import json, sys, asyncio, aiohttp
async def main(expr, title):
    async with aiohttp.ClientSession() as s:
        tabs = await (await s.get("http://127.0.0.1:8080/json")).json()
        tab = next(t for t in tabs if t.get("title") == title)
        async with s.ws_connect(tab["webSocketDebuggerUrl"], max_msg_size=0) as ws:
            await ws.send_json({"id": 1, "method": "Runtime.evaluate", "params": {"expression": expr, "returnByValue": True, "awaitPromise": True}})
            async for m in ws:
                d = json.loads(m.data)
                if d.get("id") == 1:
                    print(json.dumps(d.get("result", {}).get("result", {}).get("value", d), ensure_ascii=False)[:3000]); return
asyncio.run(main(sys.argv[1], sys.argv[2] if len(sys.argv) > 2 else "SharedJSContext"))
