#import "DittyInference.h"
#include <onnxruntime_cxx_api.h>
#include <cmath>
#include <cstring>
#include <memory>
#include <stdexcept>

namespace {

// A base64 bridge would create several temporary copies of the 31 MiB
// instrument bank. Keep a single, writable byte buffer alive for JSCore.
JSValue *instrumentBytes(NSString *path) {
    JSContext *context = JSContext.currentContext;
    if ([path isEqualToString:@"backend/instruments/generaluser-gs/GeneralUser-GS.sf2"]) {
        NSURL *file = [NSBundle.mainBundle.resourceURL URLByAppendingPathComponent:path];
        NSMutableData *bytes = [NSMutableData dataWithContentsOfURL:file];
        if (bytes.length) {
            JSObjectRef array = JSObjectMakeTypedArrayWithBytesNoCopy(
                context.JSGlobalContextRef, kJSTypedArrayTypeUint8Array,
                bytes.mutableBytes, bytes.length,
                [](void *, void *owner) { CFRelease(owner); },
                (__bridge_retained void *)bytes, nullptr);
            if (array) return [JSValue valueWithJSValueRef:array inContext:context];
        }
    }
    return [JSValue valueWithNullInContext:context];
}

// These three representations cover all twelve DiffSinger graphs. Keeping
// int64 values as bytes avoids round trips through NSNumber or JSON.
struct Format {
    NSString *__unsafe_unretained name;
    JSTypedArrayType js;
    ONNXTensorElementDataType ort;
    size_t width;
};
const Format formats[] = {
    {@"float32", kJSTypedArrayTypeFloat32Array, ONNX_TENSOR_ELEMENT_DATA_TYPE_FLOAT, 4},
    {@"int64", kJSTypedArrayTypeBigInt64Array, ONNX_TENSOR_ELEMENT_DATA_TYPE_INT64, 8},
    {@"bool", kJSTypedArrayTypeUint8Array, ONNX_TENSOR_ELEMENT_DATA_TYPE_BOOL, 1}
};

const Format &formatOf(ONNXTensorElementDataType type) {
    for (const auto &f : formats) if (f.ort == type) return f;
    throw std::runtime_error("Unexpected singer tensor type.");
}

void check(bool valid, const char *message) {
    if (!valid) throw std::runtime_error(message);
}

NSURL *modelURL(NSURL *root, NSString *path) {
    NSString *prefix = @"backend/singers/diffsinger/voices/";
    check([path hasPrefix:prefix] && [path.pathExtension isEqualToString:@"onnx"],
          "Expected a local singer model.");
    NSString *relative = [path substringFromIndex:prefix.length];
    check(([relative hasPrefix:@"nishiren/"] || [relative hasPrefix:@"aceloid/"]) &&
          ![relative.pathComponents containsObject:@".."], "Invalid singer location.");
    NSURL *file = [[root URLByAppendingPathComponent:relative] URLByResolvingSymlinksInPath];
    NSString *base = root.URLByResolvingSymlinksInPath.path;
    check([file.path hasPrefix:[base stringByAppendingString:@"/"]] &&
          [file checkResourceIsReachableAndReturnError:nil], "Install the selected singer first.");
    return file;
}

Ort::Value inputTensor(JSValue *value, ONNXTensorElementDataType expected,
                       Ort::AllocatorWithDefaultOptions &allocator) {
    check(value.isObject, "Missing singer input.");
    const auto &format = formatOf(expected);
    JSValue *data = value[@"data"], *dims = value[@"dims"];
    JSContextRef ctx = value.context.JSGlobalContextRef;
    check([value[@"type"].toString isEqualToString:format.name] && data.isObject &&
          JSValueGetTypedArrayType(ctx, data.JSValueRef, nullptr) == format.js,
          "Wrong singer input array type.");

    // Scalar inputs (steps) have rank 0 but must still contain one element.
    check(dims.isArray && dims[@"length"].toUInt32 <= 4, "Invalid singer tensor rank.");
    std::vector<int64_t> shape;
    size_t count = 1;
    // A 20 s take has < 1,800 frames with up to 384 voice values. Bound each
    // native allocation even if a future caller supplies a malformed view.
    const size_t sampleLimit = (8 * 1024 * 1024) / format.width;
    for (uint32_t i = 0, rank = dims[@"length"].toUInt32; i < rank; i++) {
        check(dims[i].isNumber, "Expected a numeric singer tensor dimension.");
        const double n = dims[i].toDouble;
        check(n > 0 && n <= sampleLimit / count && std::floor(n) == n,
              "Invalid singer tensor shape.");
        count *= static_cast<size_t>(n);
        shape.push_back(static_cast<int64_t>(n));
    }
    JSObjectRef view = JSValueToObject(ctx, data.JSValueRef, nullptr);
    const size_t bytes = count * format.width;
    check(JSObjectGetTypedArrayByteLength(ctx, view, nullptr) == bytes, "Singer tensor size mismatch.");
    auto tensor = Ort::Value::CreateTensor(allocator, shape.data(), shape.size(), expected);
    // JSCore pointers are temporary and a view may start partway through
    // its buffer. Give ORT an owned copy before making another JSCore call.
    const size_t offset = JSObjectGetTypedArrayByteOffset(ctx, view, nullptr);
    JSObjectRef buffer = JSObjectGetTypedArrayBuffer(ctx, view, nullptr);
    const size_t capacity = buffer ? JSObjectGetArrayBufferByteLength(ctx, buffer, nullptr) : 0;
    check(offset <= capacity && bytes <= capacity - offset, "Invalid singer tensor view.");
    const auto *source = static_cast<uint8_t *>(JSObjectGetArrayBufferBytesPtr(ctx, buffer, nullptr));
    check(source, "Missing singer tensor data.");
    std::memcpy(tensor.GetTensorMutableRawData(), source + offset, bytes);
    return tensor;
}

JSValue *outputTensor(JSContext *context, const Ort::Value &tensor) {
    const auto info = tensor.GetTensorTypeAndShapeInfo();
    const auto &format = formatOf(info.GetElementType());
    const auto count = info.GetElementCount();
    check(count && tensor.GetTensorSizeInBytes() == count * format.width, "Invalid singer output size.");
    JSContextRef ctx = context.JSGlobalContextRef;
    JSObjectRef array = JSObjectMakeTypedArray(ctx, format.js, count, nullptr);
    check(array, "Cannot allocate singer output array.");
    auto *destination = JSObjectGetTypedArrayBytesPtr(ctx, array, nullptr);
    check(destination, "Missing singer output storage.");
    std::memcpy(destination, tensor.GetTensorRawData(), count * format.width);
    JSValue *data = [JSValue valueWithJSValueRef:array inContext:context];
    NSMutableArray *dims = [NSMutableArray array];
    for (auto d : info.GetShape()) [dims addObject:@(d)];
    JSValue *out = [JSValue valueWithNewObjectInContext:context];
    out[@"dims"] = dims;
    out[@"size"] = @(count);
    out[@"type"] = format.name;
    out[@"data"] = data;
    return out;
}

JSValue *predict(Ort::Env &environment, NSURL *file, JSValue *feeds) {
    // The singer has six sequential stages. An acoustic model can be over
    // 230 MiB, so drop each session before the next one is constructed.
    Ort::SessionOptions options;
    options.DisableCpuMemArena().DisableMemPattern()
        .SetIntraOpNumThreads(3).SetInterOpNumThreads(1)
        .AddConfigEntry("session.intra_op.allow_spinning", "0");
    Ort::Session model(environment, file.fileSystemRepresentation, options);
    Ort::AllocatorWithDefaultOptions allocator;
    const auto inputs = model.GetInputNames(), outputs = model.GetOutputNames();
    std::vector<const char *> inputNames, outputNames;
    std::vector<Ort::Value> tensors;
    for (const auto &name : inputs) {
        auto type = model.GetInputTypeInfo(tensors.size()).GetTensorTypeAndShapeInfo().GetElementType();
        tensors.push_back(inputTensor(feeds[@(name.c_str())], type, allocator));
        inputNames.push_back(name.c_str());
    }
    for (const auto &name : outputs) outputNames.push_back(name.c_str());
    auto values = model.Run(Ort::RunOptions{nullptr}, inputNames.data(), tensors.data(), tensors.size(),
                            outputNames.data(), outputNames.size());
    JSValue *result = [JSValue valueWithNewObjectInContext:feeds.context];
    for (size_t i = 0; i < values.size(); i++) {
        result[@(outputNames[i])] = outputTensor(feeds.context, values[i]);
    }
    return result;
}
} // namespace

@implementation DittyInference {
    NSURL *_root;
    std::unique_ptr<Ort::Env> _environment;
}

- (instancetype)initWithVoicesRoot:(NSURL *)root {
    self = [super init];
    if (self) _root = root;
    return self;
}

- (void)installInContext:(JSContext *)context {
    // The context owns this block. Never capture the context itself.
    context[@"__dittyReadBytes"] = ^JSValue *(NSString *path) {
        return instrumentBytes(path);
    };
    context[@"__dittyORT"] = ^JSValue *(NSString *path, JSValue *feeds) {
        @autoreleasepool {
            try {
                NSURL *model = modelURL(self->_root, path);
                if (!self->_environment) {
                    self->_environment = std::make_unique<Ort::Env>(ORT_LOGGING_LEVEL_ERROR, "Ditty");
                    self->_environment->DisableTelemetryEvents();
                }
                return predict(*self->_environment, model, feeds);
            } catch (const std::exception &error) {
                JSContext *current = JSContext.currentContext;
                current.exception = [JSValue valueWithNewErrorFromMessage:@(error.what()) inContext:current];
                return [JSValue valueWithUndefinedInContext:current];
            }
        }
    };
}

- (void)reset {
    _environment.reset();
}

@end
