local ffi = require 'ffi'
local winstr = require 'winstr'

ffi.cdef 'int __stdcall CryptBinaryToStringA(const char*, unsigned long, unsigned long, char*, unsigned long*);'
local crypt32 = ffi.load('crypt32')

local PACKET, RUN_SCRIPT, PAGE_MESSAGE = 220, 17, 18
local PREFIX = 'rgnotify|'
local CHUNK = 30000
local LENGTH_SIZES = { 2, 4 }
local BASE64 = 0x40000001

local cef = { onMessage = function() end }

local function quote(text)
    if not text:find('[^%w %+/=%.,:;_%-]') then return '"' .. text .. '"' end
    local units, length = winstr.wide(text)
    local out = { '"' }
    for index = 0, length - 1 do
        local unit = units[index]
        if unit < 32 or unit > 126 or unit == 34 or unit == 92 or unit == 60 then
            out[#out + 1] = ('\\u%04x'):format(unit)
        else
            out[#out + 1] = string.char(unit)
        end
    end
    out[#out + 1] = '"'
    return table.concat(out)
end

local function encode(value)
    if type(value) == 'string' then return quote(value) end
    if type(value) ~= 'table' then return tostring(value) end
    local out = {}
    if #value > 0 or next(value) == nil then
        for index, item in ipairs(value) do out[index] = encode(item) end
        return '[' .. table.concat(out, ',') .. ']'
    end
    for name, item in pairs(value) do out[#out + 1] = quote(tostring(name)) .. ':' .. encode(item) end
    return '{' .. table.concat(out, ',') .. '}'
end

local function emulate(code)
    local bs = raknetNewBitStream()
    raknetBitStreamWriteInt8(bs, RUN_SCRIPT)
    raknetBitStreamWriteInt32(bs, 0)
    raknetBitStreamWriteInt16(bs, #code)
    raknetBitStreamWriteInt8(bs, 0)
    raknetBitStreamWriteString(bs, code)
    raknetEmulPacketReceiveBitStream(PACKET, bs)
    raknetDeleteBitStream(bs)
end

local function base64(data)
    local size = ffi.new('unsigned long[1]')
    crypt32.CryptBinaryToStringA(data, #data, BASE64, nil, size)
    local buffer = ffi.new('char[?]', size[0])
    crypt32.CryptBinaryToStringA(data, #data, BASE64, buffer, size)
    return ffi.string(buffer, size[0])
end

local function readFile(path)
    local handle = assert(io.open(path, 'rb'), path)
    local data = handle:read('*a')
    handle:close()
    return data
end

function cef.run(code)
    if #code <= CHUNK then return emulate(code) end
    emulate('window.rgNotifySource=""')
    for start = 1, #code, CHUNK do
        emulate('window.rgNotifySource+=' .. quote(code:sub(start, start + CHUNK - 1)))
    end
    emulate('(0,eval)(window.rgNotifySource);delete window.rgNotifySource')
end

function cef.call(method, value)
    cef.run(('window.rgNotify&&window.rgNotify.%s(%s)'):format(method, value == nil and '' or encode(value)))
end

function cef.load(directory)
    local assets = {
        css = readFile(directory .. 'ui.css'),
        emblem = base64(readFile(directory .. 'emblem.png')),
        fonts = {
            base64(readFile(directory .. 'inter-latin.woff2')),
            base64(readFile(directory .. 'inter-cyrillic.woff2')),
        },
    }
    local source = readFile(directory .. 'ui.js')
    cef.run('(0,eval)(' .. quote(source) .. ');window.rgNotify.start(' .. encode(assets) .. ')')
end

function cef.check()
    emulate('window.rgNotify||!document.body||window.cef.SendMessage(\'' .. PREFIX .. '{"type":"missing"}\',0)')
end

local function pageText(body)
    for _, size in ipairs(LENGTH_SIZES) do
        if body:sub(size + 1, size + #PREFIX) == PREFIX then
            local low, high = body:byte(1, 2)
            return body:sub(size + 1, size + low + high * 256)
        end
    end
end

function cef.intercept(id, bs)
    if id ~= PACKET then return end
    raknetBitStreamResetReadPointer(bs)
    raknetBitStreamIgnoreBits(bs, 8)
    local text
    if raknetBitStreamReadInt8(bs) == PAGE_MESSAGE then
        local rest = math.floor(raknetBitStreamGetNumberOfUnreadBits(bs) / 8)
        if rest >= #PREFIX then text = pageText(raknetBitStreamReadString(bs, rest)) end
    end
    raknetBitStreamResetReadPointer(bs)
    if not text then return end
    local ok, message = pcall(decodeJson, text:sub(#PREFIX + 1))
    if ok and type(message) == 'table' then cef.onMessage(message.type, message.value) end
    return false
end

return cef
