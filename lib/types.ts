export type SwipeAction = "like" | "pass";

export type Profile = {
  id: string;
  name: string;
  age: number;
  photo: string;
  bio: string;
  location: string;
  interests: string[];
};

export type Swipe = {
  profileId: string;
  action: SwipeAction;
  swipedAt: string;
};
