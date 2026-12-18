local ffi = require 'ffi'

ffi.cdef [[
int __stdcall MultiByteToWideChar(unsigned int, unsigned long, const char*, int, wchar_t*, int);
int __stdcall WideCharToMultiByte(unsigned int, unsigned long, const wchar_t*, int, char*, int, const char*, int*);
]]

local kernel32 = ffi.load('kernel32')
local UTF8, CP1251 = 65001, 1251

local winstr = {}

local function decode(codepage, text)
    local length = kernel32.MultiByteToWideChar(codepage, 0, text, #text, nil, 0)
    local buffer = ffi.new('wchar_t[?]', length + 1)
    if length > 0 then
        kernel32.MultiByteToWideChar(codepage, 0, text, #text, buffer, length)
    end
    return buffer, length
end

local function encode(codepage, buffer, length)
    if length == 0 then return '' end
    local size = kernel32.WideCharToMultiByte(codepage, 0, buffer, length, nil, 0, nil, nil)
    local out = ffi.new('char[?]', size)
    kernel32.WideCharToMultiByte(codepage, 0, buffer, length, out, size, nil, nil)
    return ffi.string(out, size)
end

function winstr.wide(text)
    return decode(UTF8, text)
end

function winstr.cp1251(text)
    return encode(CP1251, decode(UTF8, text))
end

return winstr
