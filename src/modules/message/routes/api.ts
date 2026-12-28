import { Router } from "express";
import { authenticate } from "@/middlewares/auth.js";
import {
	destroy,
	index,
	markDelivered,
	markRead,
	show,
	store,
	update,
} from "@/modules/message/controllers/message.controller.js";

const router = Router();

router.get("/", authenticate, index);
router.get("/:id", authenticate, show);
router.post("/", authenticate, store);
router.put("/:id", authenticate, update);
router.put("/:id/delivered", authenticate, markDelivered);
router.put("/:id/read", authenticate, markRead);
router.delete("/:id", authenticate, destroy);

export default router;
