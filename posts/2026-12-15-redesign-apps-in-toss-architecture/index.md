---
title: 미니앱 플랫폼의 안전한 확장을 위한 아키텍처 재설계
date: 2026-12-15T00:00:00+09:00
description: MAU 3000만 앱의 미니앱 플랫폼을 만들면서, 안정적인 운영과 비즈니스 성장을 모두 어렵게 만드는 문제를 해결하기 위해 아키텍처를 재설계한 과정을 공유합니다.
---

지난해 9월, 토스의 미니앱 플랫폼 앱인토스를 만드는 팀에 합류하여 미니앱이 배포되고, 로딩되고, 실행되는 기반 아키텍처의 전체 설계와 개발을 리딩하게 되었습니다.

당시 앱인토스는 미니앱이 500개도 안되는 초기 단계였습니다. 따라서 합류 직후에는 레거시 제거, 미니앱 성능 최적화, SDK 프로젝트 개선 등의 작업에 집중했고, 그 과정에서 전체 아키텍처를 파악하게 되었습니다.

그러면서 앞으로 앱인토스를 빠르게 성장시키는 동시에 안정적으로 운영하기 위해 꼭 해결해야 하는 문제들이 드러났습니다. 이 글에서는 코드 레벨의 리팩토링으로 시작해 아키텍처 전체를 재설계하기까지, 어떤 문제를 마주했고 그 과정에서 어떤 고민과 결정을 했는지 정리해보려 합니다.

# 기존 미니앱 아키텍처

토스 앱에는 React Native 빌드가 내장되어 있어 JavaScript 번들만 로딩하여 RN 뷰를 렌더링할 수 있었습니다. 그 구조에 기반하여 앱인토스 미니앱 플랫폼은 호스트 앱과 리모트 앱으로 이루어진 마이크로 프론트엔드 아키텍처로 이루어져 있었습니다.

![](./images/posts/2026-08-09-redesign-apps-in-toss-architecture/legacy-micro-frontend-architecture.png)

앱인토스의 마이크로 프론트엔드는 Webpack의 Module Federation과 동일하게 동작합니다. 호스트 앱과 리모트 앱은 동일한 JavaScript 런타임을 사용하고, 글로벌 컨텍스트를 통해 자원을 공유합니다.

호스트 앱은 앱인토스 팀에서 개발하고 배포합니다. `react-native`, `react-native-webview` 등 모든 리모트 앱이 공통으로 사용하는 네이티브 의존성을 글로벌에 주입하고, 리모트 앱을 실행하여 미니앱을 렌더링합니다.

```javascript
// 리모트 앱에서 사용할 수 있도록 공통 의존성 주입
global.__SHARED__["react-native"] = require("react-native");

// 리모트 앱 실행 후 미니앱 렌더링
const MiniApp = React.lazy(async () => {
  await loadMiniAppBundle();
  return { default: global.__SHARED__["MiniApp"] };
});

function App() {
  return (
    <Suspense>
      <MiniApp />
    </Suspense>
  );
}
```

리모트 앱은 제휴사에서 개발하고 배포합니다. 미니앱의 루트 컴포넌트를 글로벌에 주입하여 호스트 앱에서 접근할 수 있게 하고, 이때 호스트 앱에서 글로벌에 주입한 공통 의존성을 사용합니다.

```javascript
// 호스트 앱에서 주입한 의존성 사용
const { View } = global.__SHARED__["react-native"];

function App() {
  return <View>...</View>
}

// 루트 컴포넌트를 전역 변수로 주입
global.__SHARED__["MiniApp"] = App;
```

이런 구조에서는 무거운 네이티브 의존성들이 호스트 앱에 내장되고 싱글톤으로 공유되므로, 리모트 앱의 번들 크기가 줄어 클라우드 운영 비용과 엔드 유저의 네트워크 비용을 줄일 수 있습니다. 또한 호스트 앱 번들은 한 번만 로딩되어 캐싱되고 모든 리모트 앱에서 공유하므로 로딩 최적화도 가능합니다.

하지만 의존성 공유만으로는 마이크로 프론트엔드를 잘 활용하고 있다고 할 수 없었습니다. 네비게이션 UI, 디버깅을 위한 로깅, 모듈의 구현 등 앱인토스에서 제휴사에게 제공하는 공통 기능들이 모두 호스트 앱이 아니라 SDK에 내장되어 리모트 앱으로 번들링되고 있었습니다. 이 문제는 앱인토스의 초기 운영 단계부터 큰 병목으로 작용하게 됩니다.

# 플랫폼 운영의 병목

앱인토스가 비공개 운영을 마치고 공개 오픈되면서, 유저 피드백에 따라 빠르게 기존 기능을 개선하고 새로운 기능을 제공해야 했습니다. 하지만 앞서 설명한 대로 플랫폼의 거의 모든 기능이 SDK에 내장되어 릴리즈되고 있었습니다. 즉, 앱인토스가 만든 변경이 모든 미니앱에 즉시 적용되는 구조가 아니라, 제휴사가 SDK를 업데이트해서 미니앱을 다시 배포해야 적용되는 구조였던 것입니다.

```jsx
// SDK
function registerApp(App) {
  return (
    // ...
    <SafeAreaProvider>
      <Router>
        <NavigationBar />
        <App />
      </Router>
    </SafeAreaProvider>
    // ...
  );
}
export const AppsInToss = { registerApp };
```

```javascript
// 제휴사 미니앱
import { AppsInToss } from "@apps-in-toss/framework";

function App() {
  return <View>...</View>;
}

export default AppsInToss.registerApp(App);
```

이렇게 개발과 배포의 책임이 제대로 나뉘어 있지 않은 구조에서는 앱인토스와 제휴사 모두에게 불편한 상황만 생길 수 밖에 없었습니다.

앱인토스가 기능을 아무리 빠르게 개발하고 개선해도, 그 변경을 미니앱에 적용하는 주체는 제휴사였기 때문에 이터레이션을 정상적으로 할 수 없었습니다. 심지어 긴급한 버그 수정이나 보안 조치도 마찬가지였습니다. 모니터링을 하려고 해도, 실험을 하려고 해도 유의미한 모수가 어느 시점에 확보될지 알 수 없었습니다. 또한 미니앱 마다 SDK 버전이 다르기 때문에, 어떤 변경이 어느 버전에 배포되었는지를 관리해야 했고, SDK 버전 하나 하나가 관리 비용이었습니다.

결국 앱인토스가 제휴사에게 자주 업데이트를 안내하며 막대한 소통 비용을 감당하거나, 장기적으로는 최소 버전 같은 강압적인 운영 정책들을 추가하게 될 것으로 보였습니다. 하지만 그런 운영 방식은 제휴사에게도 고스란히 부담으로 전달됩니다. 앱인토스가 유의미한 앱 시장으로 성장하기 위해서는 최대한 많은 제휴사들이 얼리어답터로 입점하고 경쟁하여 성공 사례가 나와야 하는데, 제휴사 입장에서 고려했을 때 입점 부터가 매력적이지 않았던 것입니다. 따라서 앱인토스의 비즈니스가 복잡해지기 전 초기 단계에 빠르게 이 문제를 해결해야겠다고 판단하게 되었습니다.

# 호스트 앱, SDK 리팩토링

문제의 크기와 심각성에 비해 해결할 방법 자체는 간단했습니다. SDK에 번들링되는 공통 기능들을 전부 호스트 앱으로 옮기면 되었습니다. 그 과정에서 가장 중요하게 생각했던 것은 제휴사가 아무런 대응도 하지 않는 것, 즉 Breaking Change를 만들지 않는 것이었습니다.

하지만 SDK 인터페이스를 파악하면서 BC 없이는 작업할 수 없다는 것을 알게 되었습니다. 대표적인 예시가 네비게이션이었습니다. 네비게이션은 [Granite](https://www.granite.run)과 [React Navigation](https://reactnavigation.org)을 기반으로 구현되어 있었습니다.

```jsx
import { NavigationContainer, useNavigation } from '@granite-js/native/@react-navigation/native';
import { createNativeStackNavigator } from '@granite-js/native/@react-navigation/native-stack';
import { useEffect } from 'react';

const StackNavigator = createNativeStackNavigator();

export function Router(props) {
  // ...

  return (
    <NavigationContainer>
      <StackNavigator.Navigator>
        {registeredRoutes.map((route) => (
          <StackNavigator.Screen
            key={route.path}
            name={route.path}
            component={route.component}
          />
        ))}
      </StackNavigator.Navigator>
    </NavigationContainer>
  );
}

export function NavigationBar() {
  const navigation = useNavigation();

  useEffect(() => {
    navigation.setOptions({
      headerLeft: <BackButton onClick={navigation.goBack} />,
      // ...
    });
  }, [navigation]);

  return <></>;
}
```

문제는 네비게이션 기능을 외부에 노출할 때 React Navigation 사용에 대한 추상화가 없다는 것이었습니다. 제휴사가 네비게이션을 사용하려면 SDK의 내부 구현과 똑같이 React Navigation에 직접 접근해야 했습니다. 그리고 SDK가 그걸 Peer Dependency로 가지고 있었습니다.

```json
// SDK package.json
{
  "name": "@apps-in-toss/framework",
  // ...
  "peerDependencies": {
    "@granite-js/native": "*",
    // ...
  }
}
```

```jsx
// 미니앱 구현
import { useNavigation } from '@granite-js/native/@react-navigation/native';

export function HomeButton() {
  const navigation = useNavigation();

  return (
    <button
      onPress={() => {
        navigation.navigate("/");
      }}
    >
      홈으로 이동
    </button>
  );
}
```

이런 구조는 근본적으로 변경에 매우 취약합니다. React Navigation의 버전을 올리는 것, 다른 라이브러리로 교체하는 것 등이 전부 제휴사에게 BC로 작용하게 됩니다.

호스트 앱으로 SDK 구현을 옮기는 것 또한 마찬가지였습니다. 제가 생각한 방식은 위처럼 호스트 앱에서 기능을 글로벌에 주입하고, SDK 라이브러리는 프록시 역할만 하도록 바꾸는 것이었습니다. 그러면 제휴사는 기존과 동일한 인터페이스를 사용하면서도, 실제 기능의 구현과 배포는 앱인토스에서 책임질 수 있습니다.

```javascript
// 호스트 앱
function doSomething() {
  // ...
}
global.SDK.doSomething = doSomething;

// SDK
export const doSomething = global.SDK.doSomething;
```

하지만 네비게이션은 그렇게 해결할 수 없었습니다. 제휴사 코드가 SDK에서 제공하는 인터페이스가 아니라 내부 구현인 React Navigation에 직접 의존하고 있었기 때문입니다. 이것이 Peer Dependency를 활용한 인터페이스 설계에 신중해야 하는 이유입니다.

# 

# 호스트 앱 확장 시도

# 리모트 앱 샌드박싱

# 

## 1. 호스트 앱

미니앱의 유지보수는 제휴사의 책임이지만, 모든 미니앱이 공유하는 호스트 앱의 유지보수는 플랫폼의 책임입니다. 하지만 공통 기능들이 호스트 앱이 아니라 SDK에 내장되어 NPM에 배포되고 있었고, 빌드 시점에 미니앱 번들로 들어가고 있었습니다.

따라서 공통 기능을 변경하더라도 제휴사가 NPM에서 SDK를 최신 버전으로 업데이트하고, 미니앱을 다시 빌드해서 배포할 때까지 반영할 수 없었습니다. 잘 만들어둔 마이크로 프론트엔드 구조를 전혀 활용하지 못하고 있던 것이었습니다.

결국 앱인토스 팀이 원하는 속도로 공통 기능을 개선하기 어려웠습니다. 유저 편의를 위해 네비게이션 바를 간단히 수정하려고 해도, 새로운 퍼포먼스 메트릭 제공을 위해 로그를 추가하려고 해도, 유의미한 개수의 미니앱이 최신 버전의 SDK로 배포될 때까지 얼마나 걸릴지 알 수 없었습니다.

또한 SDK는 NPM 라이브러리이기 때문에 개발자의 로컬 파일시스템 내에 설치되는 것도 문제였습니다. 공통 기능에 심각한 버그가 발생해도 롤백할 수가 없고, 설치된 패키지의 소스 코드는 자유롭게 확인하고 수정까지 가능하므로 보안 위협까지 존재했습니다.

## 2. 복잡한 미니앱 빌드

앱인토스 미니앱은 React Native 또는 웹으로 개발할 수 있고, SDK도 각각 나뉘어 있습니다. 하지만 웹으로 개발하더라도 빌드 결과물은 React Native 번들입니다. 웹뷰를 렌더링하는 React Native 번들을 미리 빌드하여 SDK에 내장하고, 미니앱 빌드 시점에 온전히 동작하는 번들로 만드는 방식입니다.

```jsx
export default function App() {
  return (
    <WebView
      style={{ flex: 1 }}
      type={Ait.webViewType}
      local={{
        port: Ait.webPort,
        host: Ait.webHost
      }}
      allowsInlineMediaPlayback={Ait.allowsInlineMediaPlayback}
      pullToRefreshEnabled={Ait.pullToRefreshEnabled}
      // ...
    />
  );
}
```

```javascript
// Ait 객체 값이 아래 값으로 치환됨
export default defineConfig({
  appName: 'mini-app',
  webViewProps: {
    type: 'game',
  },
  web: {
    host: 'localhost',
    port: 3000,
    commands: {
      dev: 'vite',
      build: 'vite build',
    },
  },
  // ...
});
```

결과적으로 빌드가 끝나면 미니앱 패키징 내부는 아래와 같은 구조가 됩니다.

```
mini-app.ait
  bundle.ios.0_72_6.js
  bundle.ios.0_84_0.js
  bundle.android.0_72_6.js
  bundle.android.0_84_0.js
  web/
    index.html
    index.js
    index.css
    ...
```

이렇게 React Native 미니앱과 웹 미니앱의 빌드 포맷을 통일하면, 미니앱의 로딩 방식도 통일할 수 있다는 장점이 있습니다. 아키텍처 관점에서 웹 미니앱은 웹뷰 하나만 렌더링하는 React Native 미니앱인 것입니다.

![](./images/posts/2026-08-09-redesign-apps-in-toss-architecture/mini-apps-architecture.png)

문제는 그것 때문에 SDK 용량이 너무 커졌다는 것입니다. 웹 SDK에 내장된 React Native 번들의 총 용량은 무려 27MB였습니다. 프로덕션 번들은 약 5만 줄, 개발 서버 번들은 약 20만 줄 정도였는데, 그런 거대한 번들이 React Native 버전과 플랫폼별로 각각 필요했기 때문에 문제가 더 커진 것이었습니다. 게다가 React Native 빌드를 위해 무거운 네이티브 의존성들도 필요했기 때문에, 제휴사가 SDK를 설치하려면 최소 1분 이상 기다려야 했습니다.

![](./images/posts/2026-08-09-redesign-apps-in-toss-architecture/web-framework-prebuilt-rn-bundles.png)

또한 앱인토스 팀에서도 SDK 프로젝트의 CI에서 문제를 겪고 있었습니다. 무거운 React Native 번들을 여러 개 빌드해야 했기 때문에 SDK 빌드가 1~2분이나 걸렸고, 메모리가 큰 CI 머신을 사용해야 했습니다. 하지만 그런 머신은 운용 대수가 적었기 때문에 빌드가 시작될 때까지 오래 기다리는 상황이 많았습니다.

## 3. 런타임 샌드박싱

React Native 런타임에서는 네이티브에서 주입한 모듈을 호출할 수 있습니다. 하지만 모듈의 호출 출처를 알 수 있는 방법은 없었습니다. 예를 들어, 아래 그림에서 `Ads` 모듈을 호출한 곳은 `Script 1` 이지만, 네이티브에서 그걸 알 수는 없었습니다.

![](./images/posts/2026-08-09-redesign-apps-in-toss-architecture/native-module-calls.png)

이게 문제가 되었던 이유는, React Native 런타임에는 플랫폼 내부에서만 사용할 모듈도 주입되고 있었기 때문입니다. 하지만 네이티브에서 호출 주체가 플랫폼인지 미니앱인지 알 수가 없었기 때문에 접근 제어를 할 수 없었습니다.

그런 취약점이 있는 상황에서도 공통 기능은 SDK에 내장되어 외부에 공개되고 있었기 때문에, SDK의 구현을 읽어서 내부 모듈의 존재와 사용 방법을 쉽게 파악할 수 있었습니다.

따라서 React Native 런타임에 주입할 수 있는 네이티브 모듈이 엄격히 제한되었는데, 이 때문에 새로운 요구사항에 대응하기가 매우 어려웠습니다.

## 4. React Native 미니앱

토스는 React Native 의존성들을 앱에 내장하여 런타임을 구성하는 방식으로 React Native를 지원합니다. 따라서 토스 앱에서 실행되는 모든 React Native 번들은 앱에 내장된 의존성들의 버전에 맞추어 작성되어야 합니다.

![](./images/posts/2026-08-09-redesign-apps-in-toss-architecture/react-native-runtime-architecture.png)

그런데 이 구조가 플랫폼 운영에 큰 병목이 된 적이 있었습니다. 올해 1분기에 토스 앱에 내장된 React Native 버전이 0.72.6에서 0.84.0으로 업데이트되면서, 앱인토스의 모든 React Native 미니앱이 단기간에 0.84.0 업데이트에 대응해야 했습니다.

이때 토스 내부의 서비스들은 개수도 적고, 소스 코드를 토스가 가지고 있기 때문에 쉽게 대응할 수 있었습니다. 하지만 앱인토스 미니앱은 소스 코드를 외부 제휴사가 가지고 있기 때문에 각 제휴사와 소통하며 대응해야 했습니다. 만약 앱인토스에 출시된 React Native 미니앱이 100만 개인 상황이었다면 어땠을까요?

그렇다고 React Native가 이런 운영 부담을 감수하면서까지 미니앱 개발에 사용할 만큼 큰 장점이 있는 것도 아니었습니다. 일반적인 앱 개발 상황에서 React Native는 하나의 코드베이스로 빠르게 멀티플랫폼 앱을 출시할 수 있다는 분명한 장점이 있습니다. 하지만 앱인토스의 React Native는 그런 크로스 플랫폼 기술로 사용되는 것이 아니기 때문에 다른 관점으로 봐야 합니다.

물론 React Native는 네이티브이기 때문에 웹보다 성능이 좋아서 선택해야 한다는 의견도 많았습니다. 네이티브 뷰와 웹뷰를 비교한다면 네이티브 뷰의 성능이 더 좋은 것은 당연합니다. 웹뷰도 네이티브 뷰로 렌더링되긴 하지만, 그 이전에 HTML, CSS 파싱과 JavaScript 실행을 거치기 때문입니다. 하지만 React Native도 웹뷰와 마찬가지로 순수 네이티브 뷰가 아니고, JavaScript로 구성한 React 컴포넌트 트리를 네이티브 뷰로 렌더링하는 것이기 때문에 오버헤드가 존재합니다. 또한 앱인토스에서는 React Native와 웹 모두 번들 로딩을 통해 사용하기 때문에 첫 로딩 문제도 똑같이 존재합니다.

하지만 성능 문제를 논의하는 건 유의미하지 않았습니다. 디바이스 발열이 심하거나, 버튼을 눌렀는데 반응이 늦게 오거나, 애니메이션이 심하게 버벅이는 것처럼 유저가 체감할 수 있는 수준의 차이가 있는 건 아니었기 때문입니다.

결국 미니앱 개발에 웹 대신 React Native를 선택할 이유가 있으려면, 네이티브 API를 사용해 웹에서는 불가능한 기능을 구현할 수 있어야 한다고 생각했습니다. 하지만 앞서 설명한 샌드박싱 문제도 있었고, 앱인토스는 외부 제휴사가 배포한 코드가 실행되는 환경이기 때문에, 보안을 위해 아주 기본적인 네이티브 API만 허용되어 있어서 오히려 제휴사가 웹보다 제한된 환경에서 개발해야 했습니다.
<!-- 
# 새로운 아키텍처

이번 설계의 핵심 목표는 공통 기능을 모든 미니앱에 즉시 배포할 수 있는 레이어를 만들고, 그 레이어의 높은 보안 수준과 확장성을 확보하는 것이었습니다. 앱인토스 팀이 가장 필요로 했던 것은 공통 기능의 빠른 이터레이션이었기 때문입니다.

따라서 미니앱 런타임을 네이티브, 호스트, 미니앱 세 가지 레이어로 명확히 분리했습니다. 네이티브 레이어와 호스트 레이어에서는 앱인토스 팀이 배포한 공통 기능이 실행됩니다. 미니앱 레이어에서는 제휴사가 배포한 미니앱이 실행됩니다.

이때 공통 기능 중 네이티브에서 구현해야 하는 것은 Native 레이어에 위치하고, 네이티브 없이 React Native만으로 구현할 수 있는 것은 Mini App Host 레이어에 위치합니다. 핵심 목표를 달성하기 위해선 Mini App Host 레이어에서 더 많은 기능을 자체적으로 구현할 수 있게 하여 Native 레이어를 최소화하는 것이 중요했습니다.

이를 위해 Mini App 레이어를 웹뷰 내부로 샌드박싱하여 Mini App Host 레이어와 완전히 격리했습니다. 미니앱 개발을 웹으로만 할 수 있게 제한한 것입니다.

![](./images/posts/2026-08-09-redesign-apps-in-toss-architecture/new-mini-apps-architecture.png)

이렇게 레이어를 분리하고 각 레이어의 역할과 실행 환경을 명확히 정의하면서, 기존 아키텍처에서는 어려웠던 여러 가지 개선이 가능해졌습니다.

### 빠르고 유연한 확장

Mini App Host 레이어는 앱인토스 팀이 직접 배포하기 때문에, 제휴사의 대응 없이 OTA로 공통 기능을 업데이트할 수 있습니다. 기존에는 미니앱마다 사용하는 SDK 버전이 달라 공통 기능의 동작에도 차이가 있었지만, 이제는 모든 미니앱에 동일한 버전의 공통 기능을 제공할 수 있게 되었습니다.

또한 Mini App 레이어가 웹뷰 내부로 격리되면서 React Native 런타임에 더 많은 네이티브 모듈을 안전하게 제공할 수 있게 되었습니다. 서버 통신을 위한 암복호화나 HTTP 쿠키 설정처럼 기존에는 보안 문제로 사용하기 어려웠던 기능도 Mini App Host 레이어에서 사용할 수 있게 되었고, 그만큼 네이티브 변경 없이 구현할 수 있는 공통 기능의 범위도 크게 넓어졌습니다.

결과적으로 새로운 요구사항이 생겼을 때 토스 앱 업데이트나 제휴사의 미니앱 재배포 없이 빠르게 대응할 수 있게 되었습니다.

### 네이티브 단순화

Mini App Host 레이어에서 자체적으로 구현할 수 있는 기능이 많아지면서, 기존에 네이티브로 구현되어 있던 기능들 대부분을 React Native로 옮겨올 수 있었습니다.

이를 통해 Native 레이어에는 React Native 런타임을 준비하는 코어 로직만 남게 되었습니다. 공통 기능을 변경할 때마다 iOS, Android, React Native 세 곳을 함께 관리해야 하는 부담이 줄었고, 최소 앱 버전이 생기는 경우도 크게 줄일 수 있었습니다.

### 개발 환경 개선

기존에는 앞서 설명한 대로 React Native 미니앱과 웹 미니앱의 빌드 포맷을 통일하기 위해, 무거운 React Native 번들 여러 개를 미리 빌드하여 SDK에 내장하는 방식을 사용했습니다. 하지만 미니앱을 웹으로만 개발할 수 있게 제한하면서 SDK에서 React Native 의존을 완전히 제거할 수 있게 되었습니다.

따라서 SDK의 용량이 27MB 줄어들고 미니앱 빌드 과정이 단순화되면서, SDK 설치와 빌드 CI 시간이 분 단위에서 초 단위로 단축되었고, 제휴사와 앱인토스 팀의 개발 환경이 크게 개선되었습니다.

또한 기존에는 앱인토스 어드민과 로컬 설정 파일 두 곳에서 미니앱 정보를 관리해야 하는 문제가 있었습니다. 하지만 공통 기능을 Mini App Host 레이어로 옮기고 앱인토스 어드민에 입력된 내용을 Single Source of Truth로 사용하게 되면서, 미니앱 정보를 한 곳에서만 관리할 수 있게 되었습니다. -->

# 새로운 아키텍처

위 문제들을 해결하기 위해 미니앱 런타임 아키텍처를 처음부터 다시 만들게 되었습니다. 어떤 고민과 결정이 있었는지 실제 개발 과정을 정리해보겠습니다.

## 예상보다 커진 작업 규모

사실 처음에는 공통 기능을 플랫폼에서 독립적으로 배포할 수 없다는 문제만 알고 있었고, 기존 아키텍처에서 호스트 앱 역할을 하고 있던 Shared 번들 내부로 공통 기능을 옮기기만 하면 된다고 생각했습니다. 하지만 구현을 자세히 살펴보니 몰랐던 문제를 하나씩 마주하게 되었고, 상황이 그렇게 단순하지 않다는 걸 알게 되었습니다.

우선 공통 기능과 SDK가 너무 강하게 결합되어 있어서 도저히 분리할 수가 없었습니다. 대표적인 예시가 네비게이션이었습니다. 네비게이션은 [Granite](https://www.granite.run)과 [React Navigation](https://reactnavigation.org)을 기반으로 구현되어 있었습니다.

```jsx
import { NavigationContainer } from '@granite-js/native/@react-navigation/native';
import { createNativeStackNavigator } from '@granite-js/native/@react-navigation/native-stack';

const StackNavigator = createNativeStackNavigator();

export function Router(props) {
  // ...

  return (
    <NavigationContainer>
      <StackNavigator.Navigator>
        {registeredRoutes.map((route) => (
          <StackNavigator.Screen
            key={route.path}
            name={route.path}
            component={route.component}
          />
        ))}
        <StackNavigator.Screen>
      </StackNavigator.Navigator>
    </NavigationContainer>
  )
}
```

```jsx
import { useNavigation } from '@granite-js/native/@react-navigation/native';
import { useEffect } from 'react';

export function NavigationBar() {
  const navigation = useNavigation();

  useEffect(() => {
    navigation.setOptions({
      headerLeft: <BackButton onClick={navigation.goBack} />,
      // ...
    });
  }, [navigation]);

  return <></>;
}
```

이렇게 네비게이션의 내부 구현에서 React Navigation을 사용하는 것 자체는 문제가 아니었습니다. 문제는 그 구현이 미니앱에 그대로 노출되어 있었다는 것입니다.

이상적인 구조라면 SDK에서 React Navigation을 한 단계 추상화하여 외부에 제공했을 것입니다. 그러면 React Navigation의 버전을 올리거나 다른 라이브러리로 교체하더라도 미니앱에 제공되는 인터페이스에는 영향을 주지 않습니다.

```javascript
// SDK
import { useNavigation as _useNavigation } from '@granite-js/native/@react-navigation/native';

export function useNavigation() {
  const navigation = _useNavigation();

  return {
    // 사용 가능한 API 제한
    goBack: navigation.goBack,
    // ...
  };
}

// 미니앱
import { useNavigation } from '@apps-in-toss/framework';
```

하지만 실제 구현에서는 `@granite-js/native`가 Peer Dependency로 제공되고 있었고, 미니앱에서 React Navigation을 직접 사용하고 있었습니다. 이 구조에서는 React Navigation의 모든 기능을 사용할 수 있기 때문에, 앱인토스 팀이 의도한 범위를 벗어나는 동작까지 미니앱에서 구현할 수 있었습니다. 또한 React Navigation의 버전을 올리거나 다른 라이브러리로 교체하는 것 자체가 Breaking Change가 됩니다.

```javascript
// SDK package.json
{
  // ...
  "peerDependencies": {
    "@granite-js/native": "*",
    // ...
  }
}

// 미니앱
import { useNavigation } from '@granite-js/native/@react-navigation/native';
```

이번 작업에서 중요하게 생각했던 것 중 하나는 제휴사에게 SDK 업데이트 이외의 마이그레이션 작업을 요구하지 않는 것이었습니다. 하지만 네비게이션 구현을 Shared 번들로 옮기려면 React Navigation부터 제거해야 했기 때문에, Breaking Change를 만들 수 밖에 없는 상황이었습니다.

### 

하지만 앱인토스처럼 호스트 앱이 외부에서 개발된 리모트 앱을 실행하는 플랫폼에서는 엄격한 샌드박싱이 정말 중요합니다. 공격 수법이 다양하고 누가 어떤 피해를 입을지 예측할 수 없기 때문입니다.

### React Native



### 배포 인프라 구축

가장 먼저 했던 일은 Mini App Host와 미니앱이 배포될 S3 버킷의 구조를 설계하는 것이었습니다.

### 로딩 인프라 구축



### Host 앱 개발



### Host 앱과 미니앱 통신 인터페이스



### SDK 개발과 마이그레이션



