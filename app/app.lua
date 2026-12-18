local cef = require 'cef'
local chat = require 'chat'
local http = require 'http'
local session = require 'session'
local store = require 'store'
local updater = require 'updater'

local CONFIG_DIRECTORY = getWorkingDirectory() .. '\\config'
local COMMANDS = { 'rg', 'rgn' }
local CHATS = { staff = 'модерация', main = 'основная' }
local CHECK_INTERVAL, CONFIRM_AFTER, UPDATE_INTERVAL = 5, 10, 30 * 60
local WM_KEYDOWN, WM_KEYUP, VK_ESCAPE = 0x100, 0x101, 27
local PLAY = 1

local app = {}
local ready, opened, swallowEscape, sound = false, false, false, nil
local command
local pending = {}

local function assets()
    return app.root .. app.version .. '\\assets\\'
end

local function playSound()
    if store.settings.volume == 0 then return end
    sound = sound or loadAudioStream(assets() .. 'mention.wav')
    if not sound then return end
    setAudioStreamVolume(sound, store.settings.volume / 100)
    setAudioStreamState(sound, PLAY)
end

local function show(item)
    if store.settings.mode == 'chat' then
        local place = item.system.name == '' and CHATS[item.chat] or item.system.name .. ', ' .. CHATS[item.chat]
        chat.print(item.sender.name .. ' (' .. place .. '): ', item.parts)
    else
        cef.call('show', item)
    end
    playSound()
end

local function wanted(item)
    local settings = store.settings
    for _, id in ipairs(settings.silent) do
        if id == item.system.id then return false end
    end
    local kinds = settings.kinds[item.chat]
    return not settings.muted and kinds and kinds[item.kind == 'online' and 'all' or item.kind]
end

local function playerNick()
    local known, id = sampGetPlayerIdByCharHandle(PLAYER_PED)
    local nick = known and sampGetPlayerNickname(id) or nil
    return nick and #nick <= 24 and nick:match('^[%w_%.%$@%(%)%[%]=]+$') or nil
end

local function push()
    if not ready then return end
    cef.call('update', {
        view = session.state, online = session.online, notice = session.notice or '',
        code = session.code or '', url = session.url or '', profile = session.profile or { name = '' },
        systems = session.systems, items = session.items, settings = store.settings,
    })
end

local pageMessages = {
    missing = function()
        ready, opened = false, false
        cef.load(assets())
    end,
    ready = function()
        ready = true
        push()
    end,
    opened = function(value) opened = value == true end,
    settings = function(value)
        if type(value) == 'table' then store.update(value) end
    end,
    signIn = function() session.signIn(playerNick()) end,
    signOut = function() session.signOut() end,
    sound = playSound,
    preview = function()
        if store.settings.mode == 'window' then
            cef.call('preview')
            return playSound()
        end
        local profile = session.profile or { vkId = 0, name = '' }
        show {
            kind = 'personal', chat = 'staff', system = session.systems[1] or { name = '' },
            sender = { id = profile.vkId, name = profile.name }, parts = { { text = 'уведомления будут здесь' } },
        }
    end,
}

local function registerCommand()
    for _, name in ipairs(COMMANDS) do
        if not sampIsChatCommandDefined(name) and sampRegisterChatCommand(name, function()
            if ready then cef.call('toggle') else chat.print('Интерфейс загружается', {}) end
        end) then
            return name
        end
    end
end

local function keepUpdated()
    while true do
        local version, problem = updater.fetch(app, session.api, session.request)
        if problem then print('RG Notify: ' .. problem) end
        if version then
            while opened do wait(1000) end
            app.install(version)
            return
        end
        wait(UPDATE_INTERVAL * 1000)
    end
end

cef.onMessage = function(kind, value)
    if pageMessages[kind] then pending[#pending + 1] = { pageMessages[kind], value } end
end
session.onChange = push
session.onCode = function(url) cef.run('window.cef.Open(' .. ('%q'):format(url) .. ',1)') end
session.onMention = function(item)
    if wanted(item) then show(item) end
end

addEventHandler('onSendPacket', cef.intercept)
addEventHandler('onWindowMessage', function(code, key)
    if key ~= VK_ESCAPE then return end
    if code == WM_KEYDOWN and opened then
        swallowEscape = true
        cef.call('close')
        consumeWindowMessage(true, true)
    elseif code == WM_KEYUP and swallowEscape then
        swallowEscape = false
        consumeWindowMessage(true, true)
    end
end)
addEventHandler('onScriptTerminate', function(script)
    if script ~= thisScript() then return end
    http.cancelAll()
    if command then sampUnregisterChatCommand(command) end
    if isSampAvailable() then cef.call('destroy') end
    if sound then releaseAudioStream(sound) end
end)

function app.main()
    if not doesDirectoryExist(CONFIG_DIRECTORY) then createDirectory(CONFIG_DIRECTORY) end
    store.load(CONFIG_DIRECTORY .. '\\rg-notify.json')
    session.background(keepUpdated)
    while not isSampAvailable() do wait(200) end

    command = registerCommand()
    if command and command ~= COMMANDS[1] then chat.print('Окно открывается командой /' .. command, {}) end
    session.start()

    local started, nextCheck, confirmed = os.clock(), 0, false
    while true do
        wait(0)
        while #pending > 0 do
            local message = table.remove(pending, 1)
            message[1](message[2])
        end
        local now = os.clock()
        if now >= nextCheck then
            nextCheck = now + CHECK_INTERVAL
            cef.check()
        end
        if not confirmed and now - started > CONFIRM_AFTER then
            confirmed = true
            app.confirm()
        end
    end
end

return app
