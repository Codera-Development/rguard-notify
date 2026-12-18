local ffi = require 'ffi'
local winstr = require 'winstr'

ffi.cdef [[
typedef struct { unsigned long a; unsigned short b, c; unsigned char d[8]; } RG_GUID;
typedef struct {
    unsigned short vt, r1, r2, r3;
    union { int lVal; short boolVal; void* ptr; struct { void *a, *b; } record; };
} RG_VARIANT;
typedef struct RG_REQUEST RG_REQUEST;
typedef struct {
    long (__stdcall *QueryInterface)(RG_REQUEST*, const RG_GUID*, void**);
    unsigned long (__stdcall *AddRef)(RG_REQUEST*);
    unsigned long (__stdcall *Release)(RG_REQUEST*);
    void* dispatch[4];
    void* SetProxy;
    void* SetCredentials;
    long (__stdcall *Open)(RG_REQUEST*, wchar_t*, wchar_t*, RG_VARIANT);
    long (__stdcall *SetRequestHeader)(RG_REQUEST*, wchar_t*, wchar_t*);
    void* GetResponseHeader;
    void* GetAllResponseHeaders;
    long (__stdcall *Send)(RG_REQUEST*, RG_VARIANT);
    long (__stdcall *get_Status)(RG_REQUEST*, long*);
    void* get_StatusText;
    void* get_ResponseText;
    long (__stdcall *get_ResponseBody)(RG_REQUEST*, RG_VARIANT*);
    void* get_ResponseStream;
    void* get_Option;
    void* put_Option;
    long (__stdcall *WaitForResponse)(RG_REQUEST*, RG_VARIANT, short*);
    long (__stdcall *Abort)(RG_REQUEST*);
    long (__stdcall *SetTimeouts)(RG_REQUEST*, long, long, long, long);
} RG_REQUEST_VTBL;
struct RG_REQUEST { RG_REQUEST_VTBL* v; };
long __stdcall CoInitializeEx(void*, unsigned long);
long __stdcall CoCreateInstance(const RG_GUID*, void*, unsigned long, const RG_GUID*, void**);
wchar_t* __stdcall SysAllocStringLen(const wchar_t*, unsigned int);
void __stdcall SysFreeString(wchar_t*);
long __stdcall VariantClear(RG_VARIANT*);
long __stdcall SafeArrayAccessData(void*, void**);
long __stdcall SafeArrayUnaccessData(void*);
long __stdcall SafeArrayGetUBound(void*, unsigned int, long*);
]]

local ole32 = ffi.load('ole32')
local oleaut32 = ffi.load('oleaut32')

local VT_I4, VT_BSTR, VT_BOOL, VT_BYTES = 3, 8, 11, 0x2011
local CLSID = ffi.new('RG_GUID', { 0x2087c2f4, 0x2cef, 0x4953, { 0xa8, 0xab, 0x66, 0x77, 0x9b, 0x67, 0x04, 0x95 } })
local IID = ffi.new('RG_GUID', { 0x016fe2ec, 0xb2c8, 0x45f8, { 0xb2, 0x3b, 0x39, 0xe5, 0x3a, 0x75, 0x39, 0x6b } })

local http = {}
local active = {}
local initialized = false

local function bstr(text)
    local buffer, length = winstr.wide(text)
    return ffi.gc(oleaut32.SysAllocStringLen(buffer, length), oleaut32.SysFreeString)
end

local function variant(vt, value)
    local out = ffi.new('RG_VARIANT')
    out.vt = vt
    if vt == VT_I4 then out.lVal = value end
    if vt == VT_BOOL then out.boolVal = value and -1 or 0 end
    if vt == VT_BSTR then out.ptr = value end
    return out
end

local function createRequest()
    if not initialized then
        ole32.CoInitializeEx(nil, 2)
        initialized = true
    end
    local out = ffi.new('void*[1]')
    if ole32.CoCreateInstance(CLSID, nil, 1, IID, out) < 0 then return nil end
    return ffi.cast('RG_REQUEST*', out[0])
end

local function readBody(request)
    local body = ffi.new('RG_VARIANT')
    if request.v.get_ResponseBody(request, body) < 0 then return '' end
    local result = ''
    if body.vt == VT_BYTES then
        local last, data = ffi.new('long[1]'), ffi.new('void*[1]')
        if oleaut32.SafeArrayGetUBound(body.ptr, 1, last) >= 0
            and oleaut32.SafeArrayAccessData(body.ptr, data) >= 0 then
            result = ffi.string(data[0], last[0] + 1)
            oleaut32.SafeArrayUnaccessData(body.ptr)
        end
    end
    oleaut32.VariantClear(body)
    return result
end

local function release(task)
    if not task.request then return end
    active[task] = nil
    task.request.v.Release(task.request)
    task.request = nil
end

function http.start(options)
    local request = createRequest()
    if not request then return nil, 'no_client' end
    local task = { request = request }
    active[task] = true

    local v = request.v
    local seconds = options.timeout or 15
    v.SetTimeouts(request, 10000, 10000, 10000, seconds * 1000)
    if v.Open(request, bstr(options.method or 'GET'), bstr(options.url), variant(VT_BOOL, true)) < 0 then
        release(task)
        return nil, 'bad_url'
    end
    for name, value in pairs(options.headers or {}) do
        v.SetRequestHeader(request, bstr(name), bstr(value))
    end
    local body = options.body and bstr(options.body)
    local payload = body and variant(VT_BSTR, body) or variant(0)
    if v.Send(request, payload) < 0 then
        release(task)
        return nil, 'network'
    end
    return task
end

function http.poll(task)
    if not task.request then return 'failed' end
    local request, done = task.request, ffi.new('short[1]')
    local result = request.v.WaitForResponse(request, variant(VT_I4, 0), done)
    if result < 0 then
        release(task)
        return 'failed'
    end
    if done[0] == 0 then return 'pending' end
    local status = ffi.new('long[1]')
    request.v.get_Status(request, status)
    local response = { status = tonumber(status[0]), body = readBody(request) }
    release(task)
    return 'done', response
end

function http.cancel(task)
    if not task.request then return end
    task.request.v.Abort(task.request)
    release(task)
end

function http.cancelAll()
    local tasks = {}
    for task in pairs(active) do tasks[#tasks + 1] = task end
    for _, task in ipairs(tasks) do http.cancel(task) end
end

for _, fn in ipairs { createRequest, readBody, release, http.start, http.poll, http.cancel } do
    jit.off(fn)
end

return http
