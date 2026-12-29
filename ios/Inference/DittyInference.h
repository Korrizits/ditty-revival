#import <Foundation/Foundation.h>
#import <JavaScriptCore/JavaScriptCore.h>

NS_ASSUME_NONNULL_BEGIN

/// Install on the render queue's private JSContext. Use the same queue for
/// reset and for all scripts run in that context.
@interface DittyInference : NSObject

- (instancetype)initWithVoicesRoot:(NSURL *)root NS_DESIGNATED_INITIALIZER;
- (instancetype)init NS_UNAVAILABLE;
- (void)installInContext:(JSContext *)context NS_SWIFT_NAME(install(in:));
- (void)reset;

@end

NS_ASSUME_NONNULL_END
