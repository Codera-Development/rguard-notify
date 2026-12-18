local ffi = require 'ffi'

ffi.cdef [[
typedef struct { unsigned long size; unsigned char* data; } RG_BLOB;
int __stdcall CryptProtectData(RG_BLOB*, const wchar_t*, void*, void*, void*, unsigned long, RG_BLOB*);
int __stdcall CryptUnprotectData(RG_BLOB*, void*, void*, void*, void*, unsigned long, RG_BLOB*);
void* __stdcall LocalFree(void*);
]]

local crypt32 = ffi.load('crypt32')
local kernel32 = ffi.load('kernel32')

local DEFAULTS = {
    mode = 'window',
    x = 0.984,
    y = 0.5,
    silent = {},
    volume = 60,
    muted = false,
    kinds = {
        staff = { personal = true, reply = true, all = true },
        main = { personal = true, reply = false, all = false },
    },
}

local LIMITS = { volume = { 0, 100 }, x = { 0, 1 }, y = { 0, 1 } }
local CHOICES = { mode = { window = true, chat = true } }

local store = { settings = nil, key = nil }
local path

local function transform(fn, source)
    local input, output = ffi.new('RG_BLOB'), ffi.new('RG_BLOB')
    local buffer = ffi.new('unsigned char[?]', #source, source)
    input.size, input.data = #source, buffer
    if fn(input, nil, nil, nil, nil, 1, output) == 0 then return nil end
    local result = ffi.string(output.data, output.size)
    kernel32.LocalFree(output.data)
    return result
end

local function protect(value)
    local sealed = transform(crypt32.CryptProtectData, value)
    return sealed and (sealed:gsub('.', function(char) return ('%02x'):format(char:byte()) end))
end

local function unprotect(value)
    if type(value) ~= 'string' or #value % 2 ~= 0 or value:find('[^%x]') then return nil end
    return transform(crypt32.CryptUnprotectData, (value:gsub('..', function(pair)
        return string.char(tonumber(pair, 16))
    end)))
end

local function strings(list)
    local out = {}
    for _, value in ipairs(type(list) == 'table' and list or {}) do
        if type(value) == 'string' then out[#out + 1] = value end
    end
    return out
end

local function merge(defaults, saved)
    local out = {}
    for name, default in pairs(defaults) do
        local value = type(saved) == 'table' and saved[name] or nil
        if name == 'silent' then
            out[name] = strings(value)
        elseif type(default) == 'table' then
            out[name] = merge(default, value)
        elseif type(value) ~= type(default) or (CHOICES[name] and not CHOICES[name][value]) then
            out[name] = default
        elseif LIMITS[name] then
            out[name] = math.max(LIMITS[name][1], math.min(LIMITS[name][2], value))
        else
            out[name] = value
        end
    end
    return out
end

function store.load(file)
    path = file
    local handle = io.open(path, 'rb')
    local saved
    if handle then
        local ok, data = pcall(decodeJson, handle:read('*a'))
        saved = ok and data or nil
        handle:close()
    end
    store.settings = merge(DEFAULTS, type(saved) == 'table' and saved.settings)
    store.key = type(saved) == 'table' and unprotect(saved.key) or nil
end

function store.update(settings)
    store.settings = merge(DEFAULTS, settings)
    store.save()
end

function store.save()
    local data = encodeJson { settings = store.settings, key = store.key and protect(store.key) or '' }
    local handle = data and io.open(path .. '.new', 'wb')
    if not handle then return false end
    handle:write(data)
    handle:close()
    os.remove(path)
    return os.rename(path .. '.new', path) ~= nil
end

function store.setKey(key)
    store.key = key
    store.save()
end

return store
