/* Discover a supported installed binary, then delegate to the unmodified
 * official provider. Its launch mode uses --isolated, never an existing profile. */
import * as Official from '@deepseek-ai/dsh-experimental-browser-use-playwright-mcp';
import {discoverBrowser} from './core/browser-discovery.mjs';
export const name='qicheng-installed-browser';
export const inject=Official.inject;
export const Config=Official.Config;
export async function apply(ctx,config){
  if(config.mode!=='launch')throw Error('学院只启动独立浏览器会话，不附着用户现有浏览器。');
  const executablePath=await discoverBrowser({explicit:config.executablePath});
  Official.apply(ctx,{...config,mode:'launch',headless:config.headless!==false,executablePath});
}
