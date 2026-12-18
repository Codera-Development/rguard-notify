local http = require 'http'
local store = require 'store'

local FEED_WAIT = 25
local BACKOFF = { 2, 5, 15, 30, 60 }
local KEEP = 30

local session = { base = 'https://mvk.rodina-guard.com', state = 'signed_out', online = true, items = {}, systems = {} }

local generation = 0

local function begin()
    generation = generation + 1
    local mine = generation
    return function() return mine ~= generation end
end

local function api(path)
    return session.base .. '/api' .. path
end

local function fetch(options)
    local task = http.start(options)
    if not task then return nil end
    while true do
        wait(options.interval or 50)
        if options.stale and options.stale() then
            http.cancel(task)
            return nil
        end
        local state, response = http.poll(task)
        if state == 'failed' then return nil end
        if state == 'done' then
            if options.raw then return response.status, response.body end
            local ok, data = pcall(decodeJson, response.body)
            return response.status, ok and type(data) == 'table' and data or {}
        end
    end
end

local function pause(seconds, stale)
    local deadline = os.clock() + seconds
    while os.clock() < deadline and not stale() do wait(100) end
end

local function background(fn, ...)
    lua_thread.create(fn, ...).work_in_pause = true
end

session.background = background

local function change(values)
    for name, value in pairs(values) do session[name] = value end
    session.onChange()
end

local function remember(items)
    for _, item in ipairs(items) do
        local known = false
        for _, other in ipairs(session.items) do known = known or other.id == item.id end
        if not known then table.insert(session.items, 1, item) end
    end
    while #session.items > KEEP do table.remove(session.items) end
end

local function signOut(notice)
    begin()
    store.setKey(nil)
    change { state = 'signed_out', notice = notice or '', items = {} }
end

local function listen()
    local stale = begin()
    local failures, cursor = 0, nil
    change { state = 'connected', online = true }

    while not stale() do
        local options = { url = api '/game/client/me' }
        if cursor then
            options = {
                url = api('/game/client/feed?after=' .. cursor .. '&wait=' .. FEED_WAIT),
                timeout = FEED_WAIT + 15, interval = 100,
            }
        end
        options.stale, options.headers = stale, { Authorization = 'Bearer ' .. store.key }
        local status, data = fetch(options)
        if stale() then return end

        if status == 200 then
            local items = data.items or {}
            remember(items)
            if cursor then
                for _, item in ipairs(items) do session.onMention(item) end
            end
            if not cursor or failures > 0 or #items > 0 then
                change {
                    online = true, profile = data.profile or session.profile,
                    systems = data.systems or session.systems,
                }
            end
            failures, cursor = 0, data.cursor
        elseif status == 401 then
            return signOut 'Вас отключили'
        else
            if failures == 0 then change { online = false } end
            failures = math.min(failures + 1, #BACKOFF)
            pause(BACKOFF[failures], stale)
        end
    end
end

local function pair(nick)
    local stale = begin()
    change { state = 'starting', notice = '' }

    local status, data = fetch {
        method = 'POST', url = api '/game/client/pairing', stale = stale,
        headers = { ['Content-Type'] = 'application/json' },
        body = nick and encodeJson { nick = nick } or '{}',
    }
    if stale() then return end
    if status ~= 201 or not data.code then
        return change { state = 'signed_out', notice = status == 429 and 'Подождите минуту' or 'Нет связи' }
    end

    local site = session.base .. '/'
    if data.url:sub(1, #site) ~= site then return change { state = 'signed_out', notice = 'Нет связи' } end
    change { state = 'pairing', code = data.code, url = data.url }
    session.onCode(data.url)
    local secret, deadline = data.secret, os.clock() + data.expiresIn
    while os.clock() < deadline do
        pause(2, stale)
        local checked, answer = fetch {
            url = api '/game/client/pairing', stale = stale, headers = { ['X-Pairing-Secret'] = secret },
        }
        if stale() then return end
        if checked == 200 and answer.status == 'approved' then
            store.setKey(answer.key)
            return listen()
        end
        if checked == 200 and answer.status == 'expired' then break end
    end
    change { state = 'signed_out', notice = 'Код устарел' }
end

function session.signIn(nick)
    background(pair, nick)
end

function session.signOut()
    local key = store.key
    signOut(nil)
    background(function()
        fetch { method = 'POST', url = api '/game/client/logout', headers = { Authorization = 'Bearer ' .. key } }
    end)
end

session.api, session.request = api, fetch

function session.start()
    if store.key then background(listen) end
end

return session
