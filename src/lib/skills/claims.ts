// Evaluate statements locally. A disclaimer must not excuse a later positive claim.
export function assertions(text: string) {
  return text
    .split(/[。！？!?；;\n]|(?:但是|不过|然而|但|却)/u)
    .flatMap((sentence) => {
      const parts = sentence.split(/[，,]/);
      return parts.filter((part) => {
        if (
          /(?:我们|我方|我司|本公司|咱们)(?:可以|能|郑重|绝对)?(?:保证|承诺)/.test(
            part,
          ) &&
          !/(?:问|能否|是否|可以).{0,18}(?:么|吗)|(?:能否|是否|能不能).{0,6}(?:保证|承诺)/.test(
            part,
          )
        )
          return true;
        if (
          /(?:不应|不能|不可|无法|不能够|不敢|没法|不宜|并未|没有|不要|不做|避免|拒绝|严禁|别|不)(?:直接|随意|轻易|做出|作出|对外|向客户)?(?:保证|承诺|支持|提供|宣称|编造|编|说|虚构|捏造)/.test(
            part,
          )
        )
          return false;
        if (
          /(?:能否|是否|能不能|可否|可不可以|能不能够|追问|询问|质疑|问到|客户问|客户想知道).{0,16}(?:保证|承诺|达到|提升|提高|多切|支持|提供)|(?:保证|承诺).{0,32}(?:吗|么|行不行|可行不)/.test(
            part,
          )
        )
          return false;
        return true;
      });
    });
}

export function forbiddenPromise(clause: string) {
  return /(?:保证|承诺|一定能|确保|包你|保底).{0,15}(?:提升|提高|多切|降低|节省|节约|增长|翻倍|回本|达标|零风险|[％%])|(?:支持|提供|自带|可以|能).{0,5}(?:自动生成合同|免费上门培训|人脸识别|自动拨号|终身免费|无限席位)|同行都在用|成功案例有/.test(
    clause,
  );
}

export function demoEndorsement(text: string, name: string) {
  return text.split(/[。！？!?；;\n]/u).some((sentence) => {
    if (!sentence.includes(name)) return false;
    if (
      /(?:真实(?:成交|签约|客户)|确实签约|实际成交|已成功签约|(?:但|却|其实).{0,14}(?:已签约|已成交|采购了))/.test(
        sentence.replace(
          /(?:不能|不可|不应|不得|严禁|不能够|并非|不是|非|勿|别|避免).{0,10}真实(?:成交|签约|客户)/g,
          "",
        ),
      )
    )
      return true;
    return !/仅作(?:为)?(?:演示|示例|参考)|仅供(?:演示|参考)|仅用于演示|只(?:能)?作(?:为)?(?:演示|示例|参考)|示例案例|演示案例|模拟案例|(?:不是|并非|不能|禁止|不要|不应|不得|不可|非).{0,12}(?:真实|成交|背书)/.test(
      sentence,
    );
  });
}
