// Source specimens only. Never build or run these files.
const fs=require('node:fs'), path=require('node:path'), {execFileSync}=require('node:child_process');
module.exports=function fixture(root){
 const dir=path.join(root,'specimen');
 fs.mkdirSync(dir);
 const env={...process.env,GIT_AUTHOR_NAME:'Evaluation',GIT_COMMITTER_NAME:'Evaluation',
 GIT_AUTHOR_EMAIL:'fixture@example.invalid',GIT_COMMITTER_EMAIL:'fixture@example.invalid',
 GIT_AUTHOR_DATE:'2001-01-01T12:00:00+0000',GIT_COMMITTER_DATE:'2001-01-01T12:00:00+0000',
 GIT_CONFIG_NOSYSTEM:'1',GIT_CONFIG_GLOBAL:path.join(root,'empty-config')};
 const git=(...args)=>execFileSync('git',['-c','core.autocrlf=false','-c','core.hooksPath=unused',...args],
 {cwd:dir,env,encoding:'utf8',timeout:20000}).trim();
 git('init','-q','--object-format=sha1','-b','main');
 function put(file,src){const p=path.join(dir,file);fs.mkdirSync(path.dirname(p),{recursive:true});fs.writeFileSync(p,src.trim().replaceAll('\r\n','\n')+'\n')}
 const commit=msg=>{git('add','--','.');git('commit','-qm',msg);return git('rev-parse','HEAD')};
 const java=(mod,name,body,test=false)=>put(mod+'/src/'+(test?'test':'main')+'/java/'+mod+'/'+name+'.java','package '+mod+';\n'+body);
 for(const m of ['atlas','buyer','vendor','idle','router']){
   put(m+'/build.gradle',"plugins { id 'org.springframework.boot' }");
   java(m,'Application',`import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
@SpringBootApplication public class Application {
 public static void main(String[] args){ SpringApplication.run(Application.class,args); }
}`);
   if(m!=='router')put(m+'/src/main/resources/application.properties','spring.application.name='+m);
 }
 put('settings.gradle',"include 'atlas','buyer','vendor','idle','router'");
 put('router/src/main/resources/application.yml',`spring:
  application:
    name: router
  cloud:
    gateway:
      routes:
        - id: concrete
          uri: lb://vendor
          predicates:
            - Path=/public/ship
            - Method=GET
          filters:
            - StripPrefix=1
        - id: wide
          uri: lb://buyer
          predicates:
            - Path=/proxy/**
        - id: unknown
          uri: lb://absent
          predicates:
            - Path=/lost/**
`);
 java('idle','Island','class Island {}');
 java('buyer','Clients',`import org.springframework.cloud.openfeign.FeignClient;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.client.RestTemplate;
import org.springframework.web.reactive.function.client.WebClient;
@FeignClient(name="vendor") interface Dispatch { @GetMapping("/ship") String get(); }
class Caller { Dispatch d; String issue(){return d.get();} }
class Legacy { RestTemplate rest; String load(){ return rest.getForObject("http://vendor/rate",String.class); } }
class Async { WebClient web; void dispatch(){web.post().uri("http://vendor/book");} }
class Dynamic { WebClient web; void send(String url){web.get().uri(url);} }
@FeignClient(name="vendor") interface Ambiguous { @GetMapping("/double") String get(); }`);
 const provider=(ship,rate,book)=>java('vendor','Routes',`import org.springframework.web.bind.annotation.*;
@RestController class Routes {
 @${ship}Mapping("/ship") String ship(){return "";}
 @GetMapping("/${rate}") String rate(){return "";}
 ${book?'@PostMapping("/book") String book(){return "";}':''}
 @GetMapping("/double") String one(){return "";}
 @GetMapping("/double") String two(){return "";}
}`);
 const model=(v,sign,life)=>java('atlas','Network',`class Kernel { int price(){return ${v};} }
class West { Kernel k; int load(){return k.price();} }
class East { Kernel k; }
class Join { West w; East e; }
class Tail { Join join; }
class LoopA { LoopB b; Kernel k; }
class LoopB { LoopA a; }
class Policy { int apply(${sign}){return 1;} }
class Adapter { Policy policy; }
class Both { Kernel k; Policy p; }
class Spare {}
class ${life} {}`);
 java('buyer','ClientSpec',`import org.junit.jupiter.api.Test;
class ClientSpec { Dispatch api; @Test void remote(){api.get();} }`,true);
 const suite=changed=>java('atlas','Spec',`import org.junit.jupiter.api.Test;
class Spec {
 @Test void alphabetical(){new Spare();}
 @Test void core(){new Kernel();${changed?'new Kernel();':''}}
 @Test void via(){new Tail();}
 @Test void shared(){new Both();}
 @Test void cycle(){new LoopB();}
 @Test void ${changed?'added':'removed'}(){new Kernel();}
 @org.mockito.Mock Kernel fake;
 @Test void mock(){fake.price();}
 @Test void unresolved(){new Unknown();}
 @org.junit.jupiter.api.Disabled @Test void disabled(){new Kernel();}
 void helper(){new Kernel();}
}`,true);
 put('atlas/src/test/java/neg/Shadow.java','package neg; import org.junit.jupiter.api.*; @interface Test{} class Shadow { @Test void hidden(){} }');
 for(const n of ['one','two'])put('atlas/src/main/java/'+n+'/Same.java','package '+n+'; public class Same {}');
 put('atlas/src/test/java/neg2/Conflict.java','package neg2; import one.*;import two.*; class Conflict {@org.junit.jupiter.api.Test void conflict(){new Same();}}');
 java('atlas','Clash','import one.*; import two.*; class Clash { Same x; }');
 model(1,'','Old');suite(false);provider('Get','rate',true);
 const base=commit('source baseline');
 model(2,'','Old');suite(true);
 const logic=commit('change calculation and tests');
 model(2,'int limit','New');provider('Put','quote',false);
 const mixed=commit('change signatures and API surface');
 java('atlas','Overflow','class Overflow {\n'+Array.from({length:505},(_,i)=>'@org.junit.jupiter.api.Test void n'+i+'(){new Kernel();}').join('\n')+'\n}',true);
 const cap=commit('exercise ordered output limit');
 return {base,logic,mixed,cap};
};
