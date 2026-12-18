script_name 'RG Notify'
script_author 'Rodina Guard'
script_moonloader(26)

local ROOT = getWorkingDirectory() .. '\\rg-notify\\'
local MAX_FAILED_STARTS = 2

local function read()
    local file = io.open(ROOT .. 'state.json', 'rb')
    if not file then return {} end
    local ok, state = pcall(decodeJson, file:read('*a'))
    file:close()
    return ok and type(state) == 'table' and state or {}
end

local function write(state)
    local file = assert(io.open(ROOT .. 'state.json', 'wb'))
    file:write(encodeJson(state))
    file:close()
end

local function rollback(state)
    write { current = state.previous, blocked = state.current }
    return read()
end

local function load(version)
    package.path = ROOT .. version .. '\\?.lua;' .. package.path
    return require 'app'
end

local state = read()
if state.trial and state.previous then
    if (state.starts or 0) >= MAX_FAILED_STARTS then
        state = rollback(state)
    else
        state.starts = (state.starts or 0) + 1
        write(state)
    end
end

local path = package.path
local ok, app = pcall(load, state.current)
if not ok and state.previous then
    print('RG Notify: ' .. tostring(app))
    state = rollback(state)
    package.path = path
    for name in pairs(package.loaded) do
        if name == 'app' then package.loaded[name] = nil end
    end
    ok, app = pcall(load, state.current)
end
assert(ok, app)

app.version = state.current
app.blocked = state.blocked
app.root = ROOT
app.confirm = function()
    if state.trial then write { current = state.current, previous = state.previous } end
end
app.install = function(version)
    write { current = version, previous = state.current, trial = true, starts = 0 }
    thisScript():reload()
end

function main()
    app.main()
end
