// Exercise the shipping bridge on Apple Silicon using the repository's
// installed voices and npm's macOS build of the same native runtime.
#import "DittyInference.h"

static NSURL *resource(NSString *path) {
    if ((![path hasPrefix:@"backend/"] && ![path isEqualToString:@"song_catalog.csv"]) ||
        [path.pathComponents containsObject:@".."]) return nil;
    return [NSBundle.mainBundle.resourceURL URLByAppendingPathComponent:path];
}

static void logLine(NSString *line) {
    fprintf(stderr, "%s\n", line.UTF8String);
}

int main(int argc, const char *argv[]) {
    @autoreleasepool {
        if (argc < 3) return 2;
        JSContext *context = [JSContext new];
        context.exceptionHandler = ^(JSContext *ctx, JSValue *error) {
            logLine(error.toString);
            logLine(error[@"stack"].toString);
            ctx.exception = error;
        };
        context[@"__dittyLog"] = ^(NSString *line) { logLine(line); };
        context[@"__dittyReadText"] = ^NSString *(NSString *path) {
            NSURL *file = resource(path);
            return file ? [NSString stringWithContentsOfURL:file encoding:NSUTF8StringEncoding error:nil] : nil;
        };
        context[@"__dittyFileSize"] = ^id(NSString *path) {
            NSNumber *size = nil;
            [resource(path) getResourceValue:&size forKey:NSURLFileSizeKey error:nil];
            return size ?: NSNull.null;
        };
        context[@"__dittyReadBase64"] = ^NSString *(NSString *path) {
            NSURL *file = resource(path);
            return file ? [[NSData dataWithContentsOfURL:file] base64EncodedStringWithOptions:0] : nil;
        };
        context[@"__dittyProgress"] = ^(NSString *phase) { logLine(phase); };
        __block int status = 1;
        context[@"finish"] = ^(BOOL success) { status = success ? 0 : 1; };
        NSMutableArray *routes = [NSMutableArray array];
        for (int i = 3; i < argc; i++) [routes addObject:@(argv[i])];
        context[@"routes"] = routes;
        DittyInference *bridge = [[DittyInference alloc] initWithVoicesRoot:resource(@"backend/singers/diffsinger/voices")];
        [bridge installInContext:context];
        for (int i = 1; i <= 2; i++) {
            NSError *error;
            NSURL *url = [NSURL fileURLWithPath:@(argv[i])];
            NSString *script = [NSString stringWithContentsOfURL:url encoding:NSUTF8StringEncoding error:&error];
            if (!script) { logLine(error.description); return 1; }
            [context evaluateScript:script withSourceURL:url];
            if (context.exception) return 1;
        }
        [bridge reset];
        return status;
    }
}
