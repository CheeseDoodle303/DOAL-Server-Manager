import type {RelayEndpoint} from './remoteRelay';
export type RemoteAccount=import('./accountTypes').Account;
export type RemoteDevice={id:string;name:string;account:string;createdAt:number;lastSeen:number;expiresAt:number};
export type HostState={running:boolean;addresses:string[];address?:string;port?:number;fingerprint?:string;devices:RemoteDevice[];pair?:string;pairExpires?:number;configuredAddress?:string;configuredPort?:number;auto?:boolean;relay?:RelayEndpoint;relayStatus?:{ready:boolean;waiting:number;active:number;error:string};remembered?:boolean;startupError?:string};
export type ClientState={connected:boolean;address?:string;port?:number;account?:RemoteAccount;fingerprint?:string;relay?:RelayEndpoint;remembered?:boolean;storageError?:string};
export type RemoteReply={ok:boolean;error?:string;value?:unknown};
