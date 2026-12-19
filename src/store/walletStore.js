import { create } from 'zustand';
export const useWalletStore = create(set => ({ balance:null, transactions:[], loaded:false, setBalance:balance=>set({balance}), setTransactions:transactions=>set({transactions}), setLoaded:loaded=>set({loaded}), clearWallet:()=>set({balance:null,transactions:[],loaded:false}) }));
