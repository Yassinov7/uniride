import { create } from 'zustand';
export const useRideRequestStore = create(set => ({ requests:[],loadingreq:false,timingGroup:null,timingData:[],setRequests:requests=>set({requests}),setLoadingreq:loadingreq=>set({loadingreq}),setTimingGroup:timingGroup=>set({timingGroup}),setTimingData:timingData=>set({timingData}) }));
