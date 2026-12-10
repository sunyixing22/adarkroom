/*
 * 内容层：全部是数据，不含逻辑。
 * 结构同原作 events/ 目录——一个事件就是一个对象。
 */

/* ============ 全局小事 ============ */
Events.Global = [

	{
		title: '车 alarm',
		isAvailable: function () { return true; },
		scenes: {
			start: {
				text: ['街对面一辆车的报警器自己响了两声，停了。', '又响了两声。'],
				buttons: {
					wait: { text: '等它停', nextScene: 'end' },
					go: {
						text: '去看',
						nextScene: 'end',
						loot: { '零件': { min: 1, max: 3, chance: 0.8 } },
						onChoose: function () { $SM.add('stores.铁皮', 2); }
					}
				}
			}
		}
	},

	{
		title: '下雨',
		isAvailable: function () { return true; },
		scenes: {
			start: {
				text: ['雨点砸在卷帘门上，很响。', '外面的动静被压下去了。'],
				buttons: {
					listen: {
						text: '听着',
						nextScene: 'end',
						onChoose: function () {
							if ($SM.get('game.buildings["雨水收集器"]', true) > 0) {
								$SM.add('stores.净水', 12);
								Notifications.notify(null, '接了一桶，够喝两天', true);
							}
						}
					}
				}
			}
		}
	}
];

/* ============ 便利店阶段 ============ */
Events.Shelter = [

	{
		title: '敲门',
		isAvailable: function () {
			return Engine.activeModule === Shelter &&
				$SM.get('game.shelter.handyman', true) >= 1 &&
				$SM.get('game.shelter.power', true) >= 40;
		},
		scenes: {
			start: {
				text: ['卷帘门被人拍了两下，停住。', '缝隙里能看见一双鞋。鞋是干的。'],
				notification: '有人在拍门',
				buttons: {
					let: {
						text: '开门',
						nextScene: 'in',
						onChoose: function () {
							$SM.add('game.population', 1);
							if ($SM.get('features.location.yard')) Yard.update();
							Stores.update();
						}
					},
					shut: { text: '不开', nextScene: 'end' },
					ask: { text: '先问', nextScene: 'ask' }
				}
			},
			ask: {
				text: ['隔着门问了一句。', '外面说：二楼，一个人，两天没喝水。'],
				buttons: {
					let: {
						text: '开门',
						nextScene: 'end',
						onChoose: function () {
							$SM.add('game.population', 1);
							$SM.add('stores.净水', -2);
							if ($SM.get('features.location.yard')) Yard.update();
						}
					},
					shut: { text: '算了', nextScene: 'end' }
				}
			},
			'in': {
				text: ['人贴着墙进来，先把门顶回去，才转过身。', '他说他叫不上自己的名字了，随便叫。'],
				buttons: { ok: { text: '给他个位置', nextScene: 'end' } }
			}
		}
	},

	{
		title: '监控带',
		isAvailable: function () {
			return Engine.activeModule === Shelter &&
				$SM.get('game.shelter.power', true) >= 60 &&
				!$SM.get('game.seenTape');
		},
		scenes: {
			start: {
				text: ['收银机下面有个纸箱，压着一盘监控带。', '标签上写着日期，是爆发那天。'],
				notification: '收银台底下有东西',
				onLoad: function () { $SM.set('game.seenTape', 1, true); },
				buttons: {
					watch: {
						text: '看',
						nextScene: 'watch',
						onChoose: function () { $SM.addPerk('冷血'); }
					},
					burn: { text: '不看', nextScene: 'end' }
				}
			},
			watch: {
				text: [
					'画面里是这家店。收银员在数钱。',
					'门口进来一个人，走得很慢，然后开始撞货架。',
					'后面的事你都知道了。'
				],
				buttons: { ok: { text: '关掉', nextScene: 'end' } }
			}
		}
	},

	{
		title: '冰柜',
		isAvailable: function () {
			return Engine.activeModule === Shelter && $SM.get('stores.罐头', true) > 20;
		},
		scenes: {
			start: {
				text: ['冰柜停了。里面的东西开始化。', '味道顺着后门飘出去。'],
				notification: '冰柜化了',
				buttons: {
					clear: {
						text: '清空',
						nextScene: 'end',
						onChoose: function () {
							$SM.add('stores.罐头', -8);
							Notifications.notify(null, '扔到后巷，盖了土', true);
						}
					},
					burn: {
						text: '拖出去烧',
						cost: { '木板': 30 },
						nextScene: 'end',
						onChoose: function () { Notifications.notify(null, '烧到半夜。街上安静了很久', true); }
					}
				}
			}
		}
	},

	{
		title: '有人发烧',
		isAvailable: function () {
			return Engine.activeModule === Shelter && $SM.get('game.population', true) > 2;
		},
		scenes: {
			start: {
				text: ['仓库里有人在咳。', '老周把他挪到最里面那张床。'],
				notification: '有人发烧',
				buttons: {
					meds: {
						text: '给药',
						cost: { '药品': 2 },
						nextScene: 'end',
						onChoose: function () { Notifications.notify(null, '第二天退烧了。谁都松了一口气', true); }
					},
					wait: {
						text: '再观察',
						nextScene: 'wait',
						onChoose: function () {
							if (Math.random() < 0.5) {
								$SM.add('game.population', -1);
								if ($SM.get('features.location.yard')) Yard.update();
							}
						}
					}
				}
			},
			wait: {
				text: ['第二天早上，那张床是空的。', '被子叠好了。门没开过。'],
				buttons: { ok: { text: '去找', nextScene: 'end' } }
			}
		}
	}
];

/* ============ 后院阶段 ============ */
Events.Yard = [

	{
		title: '夜袭',
		isAvailable: function () {
			return Engine.activeModule === Yard && $SM.get('game.population', true) > 3;
		},
		scenes: {
			start: {
				text: ['后半夜，卷帘门被撞。不是人敲的节奏。', '木板在响。'],
				notification: '有东西在撞门',
				buttons: {
					hold: {
						text: '顶住',
						nextScene: 'result',
						onChoose: function () {
							var bar = $SM.get('game.buildings["木板围挡"]', true);
							var guards = $SM.get('game.workers["守卫"]', true);
							var loss = Math.max(0, 3 - Math.floor(bar / 3) - guards);
							if (loss > 0) {
								$SM.add('game.population', -loss);
								if ($SM.get('features.location.yard')) Yard.update();
							}
						}
					},
					flee: {
						text: '退到仓库',
						nextScene: 'result',
						onChoose: function () {
							$SM.add('stores.罐头', -15);
							$SM.add('stores.木板', -20);
						}
					}
				}
			},
			result: {
				text: ['天亮的时候，外面安静了。', '门口堆着几具，分不清哪个是昨晚的。'],
				buttons: { ok: { text: '清理', nextScene: 'end' } }
			}
		}
	},

	{
		title: '分东西',
		isAvailable: function () {
			return Engine.activeModule === Yard && $SM.get('stores.罐头', true) > 40;
		},
		scenes: {
			start: {
				text: ['有人提议按人头分。', '也有人说，干活的多拿。'],
				notification: '为了罐头起了争执',
				buttons: {
					equal: {
						text: '按人头',
						nextScene: 'end',
						onChoose: function () {
							$SM.add('stores.罐头', -20);
							$SM.add('game.population', 1);
						}
					},
					work: {
						text: '按出力',
						nextScene: 'end',
						onChoose: function () {
							$SM.add('stores.罐头', -10);
							$SM.add('game.population', -1);
							if ($SM.get('features.location.yard')) Yard.update();
						}
					}
				}
			}
		}
	},

	{
		title: '走了一个',
		isAvailable: function () {
			return Engine.activeModule === Yard && $SM.get('game.population', true) > 5;
		},
		scenes: {
			start: {
				text: ['早上少了个人。包和鞋都不见了。', '货架上少了三天的口粮。'],
				notification: '有人半夜走了',
				buttons: {
					chase: {
						text: '追',
						nextScene: 'end',
						onChoose: function () {
							$SM.add('stores.罐头', -6);
							if (Math.random() < 0.5) Notifications.notify(null, '在路口看见了他。他没回头', true);
						}
					},
					accept: {
						text: '算了',
						nextScene: 'end',
						onChoose: function () {
							$SM.add('game.population', -1);
							if ($SM.get('features.location.yard')) Yard.update();
						}
					}
				}
			}
		}
	}
];

/* ============ 街区遭遇 ============ */
Events.Encounters = [

	{
		title: '一只',
		isAvailable: function () { return District.active; },
		scenes: {
			start: {
				text: ['一个从楼道里挪出来。', '膝盖不打弯，走得挺稳。'],
				combat: true,
				enemy: { name: '行尸', health: 8, damage: 1, delay: 3, chara: '†', infect: 0.25 },
				loot: { '罐头': { min: 1, max: 3, chance: 0.6 } },
				nextScene: 'end'
			}
		}
	},

	{
		title: '三只',
		isAvailable: function () {
			return District.active && Math.abs(District.pos()[0] - 15) + Math.abs(District.pos()[1] - 15) > 5;
		},
		scenes: {
			start: {
				text: ['三个。走在前面的那个，衣服还是工装。', '它们同时转过头。'],
				combat: true,
				enemy: { name: '尸群', health: 18, damage: 2, delay: 2, chara: '‡', infect: 0.5 },
				loot: { '零件': { min: 1, max: 3, chance: 1 }, '铁皮': { min: 1, max: 3, chance: 0.8 } },
				nextScene: 'end'
			}
		}
	},

	{
		title: '刚变的一个',
		isAvailable: function () {
			return District.active && Math.abs(District.pos()[0] - 15) + Math.abs(District.pos()[1] - 15) > 8;
		},
		scenes: {
			start: {
				text: ['巷子里冲出来一个。它在跑。', '跑得不稳，但很快。'],
				combat: true,
				enemy: { name: '感染者', health: 12, damage: 3, delay: 2, chara: '▲', infect: 0.6 },
				loot: { '药品': { min: 1, max: 2, chance: 0.7 } },
				nextScene: 'end'
			}
		}
	},

	{
		title: '有人',
		isAvailable: function () {
			return District.active && $SM.get('stores.罐头', true) > 5;
		},
		scenes: {
			start: {
				text: ['两个人，站在超市门口，有棍子。', '其中一个指了指你的包。'],
				combat: true,
				enemy: { name: '掠夺者', health: 16, damage: 2, delay: 3, chara: '☓' },
				loot: { '子弹': { min: 2, max: 6, chance: 0.8 }, '药品': { min: 1, max: 3, chance: 0.6 } },
				nextScene: 'end'
			}
		}
	}
];

/* ============ 地标 ============ */
Events.Setpieces = {

	house: {
		title: '居民楼',
		scenes: {
			start: {
				text: ['一栋六层的老楼。单元门被撬过。', '楼道里很黑，扶手是湿的。'],
				notification: '一栋居民楼',
				buttons: {
					up: { text: '上楼', nextScene: 'floor' },
					leave: { text: '走开', nextScene: 'end' }
				}
			},
			floor: {
				text: ['三楼有一户门是开的。', '鞋架上的鞋摆得很整齐。'],
				loot: { '罐头': { min: 4, max: 12, chance: 1 }, '净水': { min: 2, max: 6, chance: 0.8 }, '木板': { min: 5, max: 15, chance: 1 } },
				buttons: {
					deeper: {
						text: '往里走',
						nextScene: 'bed',
						available: function () { return Math.random() < 0.55; }
					},
					out: { text: '下楼', nextScene: 'end' }
				}
			},
			bed: {
				text: ['里屋床上躺着一个人形，盖着被子。', '被子下面在动。'],
				combat: true,
				enemy: { name: '床上的人', health: 10, damage: 2, delay: 3, chara: '†', infect: 0.45 },
				loot: { '药品': { min: 1, max: 3, chance: 1 }, '子弹': { min: 1, max: 4, chance: 0.5 } },
				nextScene: 'end'
			}
		}
	},

	pharmacy: {
		title: '药店',
		scenes: {
			start: {
				text: ['卷帘门拉了一半。里面是黑的。', '门口贴着一张纸：口罩售完。'],
				notification: '一家药店',
				buttons: {
					enter: { text: '钻进去', nextScene: 'in' },
					leave: { text: '不进', nextScene: 'end' }
				}
			},
			'in': {
				text: ['柜台被翻过了。处方药那一格是空的。', '后面仓库的门还锁着。'],
				loot: { '药品': { min: 3, max: 8, chance: 1 }, '净水': { min: 1, max: 3, chance: 0.5 } },
				buttons: {
					force: {
						text: '撬仓库',
						nextScene: 'back',
						onChoose: function () { if (Math.random() < 0.4 && District.health) District.health -= 2; }
					},
					out: { text: '出去', nextScene: 'end' }
				}
			},
			'back': {
				text: ['锁很旧，撬棍一别就开了。', '里面整箱的药，还有两箱生理盐水。'],
				loot: { '药品': { min: 8, max: 16, chance: 1 } },
				buttons: { ok: { text: '搬走', nextScene: 'end' } }
			}
		}
	},

	store: {
		title: '超市',
		scenes: {
			start: {
				text: ['大超市，门口的推车堆成了墙。', '里面的应急灯还亮着，不知道靠什么。'],
				notification: '一家大超市',
				buttons: {
					enter: { text: '进去', nextScene: 'aisle' },
					leave: { text: '绕开', nextScene: 'end' }
				}
			},
			aisle: {
				text: ['零食区被扫空了。米面区还剩一半。', '收银台那边有人在翻东西。'],
				loot: { '罐头': { min: 10, max: 25, chance: 1 }, '净水': { min: 5, max: 12, chance: 1 }, '木板': { min: 10, max: 20, chance: 0.7 } },
				buttons: {
					check: {
						text: '看看是谁',
						nextScene: 'who',
						available: function () { return Math.random() < 0.6; }
					},
					out: { text: '退出去', nextScene: 'end' }
				}
			},
			who: {
				text: ['两个，蹲在收银台后面。', '听见脚步，一起站起来。'],
				combat: true,
				enemy: { name: '占了超市的人', health: 20, damage: 3, delay: 3, chara: '☓' },
				loot: { '子弹': { min: 4, max: 10, chance: 1 }, '药品': { min: 2, max: 5, chance: 1 } },
				nextScene: 'end'
			}
		}
	},

	hardware: {
		title: '五金店',
		scenes: {
			start: {
				text: ['卷帘门塌了一半，正好能爬进去。', '地上全是螺丝和钉子。'],
				notification: '一家五金店',
				buttons: {
					take: {
						text: '装一包',
						nextScene: 'end',
						onChoose: function () {
							$SM.add('stores.铁皮', 20 + Math.floor(Math.random() * 20));
							$SM.add('stores.零件', 5 + Math.floor(Math.random() * 8));
							$SM.add('stores.木板', 10 + Math.floor(Math.random() * 15));
						}
					},
					search: {
						text: '翻里间',
						nextScene: 'gun',
						available: function () { return Math.random() < 0.4; }
					}
				}
			},
			gun: {
				text: ['里间是个仓库。角落里有个上锁的铁皮柜。', '柜子里是一把猎枪，两盒弹。'],
				loot: { '霰弹枪': 1, '子弹': { min: 10, max: 20, chance: 1 } },
				buttons: { ok: { text: '拿走', nextScene: 'end' } }
			}
		}
	},

	fuel: {
		title: '加油站',
		scenes: {
			start: {
				text: ['加油站的棚子还立着，灯全灭。', '加油机被砸开过，油淌了一地，早干了。'],
				notification: '一座加油站',
				buttons: {
					under: { text: '去地下油库', nextScene: 'tank' },
					leave: { text: '走开', nextScene: 'end' }
				}
			},
			tank: {
				text: ['油库的盖子是开的。', '底下还有，闻得出来。'],
				onLoad: function () {
					$SM.add('stores.柴油', 8 + Math.floor(Math.random() * 10));
					$SM.add('stores.零件', 3);
				},
				buttons: { ok: { text: '抽满', nextScene: 'end' } }
			}
		}
	},

	police: {
		title: '派出所',
		scenes: {
			start: {
				text: ['派出所的院子门开着。', '一辆警车横在门口，玻璃碎了。'],
				notification: '一处派出所',
				buttons: {
					car: { text: '翻警车', nextScene: 'arm' },
					building: { text: '进楼', nextScene: 'inside' }
				}
			},
			arm: {
				text: ['后备箱里有一个枪套，空的。', '后座上有个包，里面有弹匣。'],
				loot: { '子弹': { min: 8, max: 18, chance: 1 }, '手枪': 1 },
				buttons: { ok: { text: '收起来', nextScene: 'end' } }
			},
			inside: {
				text: ['值班室里有人坐着，制服还在。', '它听见门响，抬起头。'],
				combat: true,
				enemy: { name: '值班的', health: 20, damage: 3, delay: 3, chara: '†', infect: 0.5 },
				loot: { '子弹': { min: 10, max: 20, chance: 1 }, '药品': { min: 2, max: 4, chance: 1 } },
				nextScene: 'end'
			}
		}
	},

	horde: {
		title: '尸群',
		scenes: {
			start: {
				text: ['街口堵着几十个。', '它们没看见你，只是在原地晃。'],
				notification: '前面有一大群',
				buttons: {
					sneak: { text: '贴着墙过去', nextScene: 'made' },
					back: { text: '绕路', nextScene: 'end' }
				}
			},
			made: {
				text: ['走到一半，有人的对讲机响了。', '整条街同时转过头。'],
				combat: true,
				enemy: { name: '尸群', health: 30, damage: 4, delay: 2, chara: '‡', infect: 0.55 },
				loot: {},
				nextScene: 'end'
			}
		}
	},

	overpass: {
		title: '立交',
		scenes: {
			start: {
				text: ['立交桥下停着一辆厢式货车。', '车门没锁。'],
				notification: '桥下有一辆货车',
				onLoad: function () {
					$SM.set('features.location.evac', true, true);
					if (!Evac.panel) Evac.init();
					Engine.updateSliderWidth();
				},
				buttons: {
					look: { text: '看一会儿', nextScene: 'end' },
					back: { text: '回去', nextScene: 'end' }
				}
			}
		}
	},

	exit: {
		title: '出城口',
		scenes: {
			start: {
				text: ['外环的入口被封了，一排水泥墩。', '墩子后面是空的路。'],
				notification: '外环入口',
				buttons: {
					look: {
						text: '看过去',
						nextScene: 'end',
						onChoose: function () {
							Notifications.notify(null, '路是空的。看得见很远', true);
						}
					},
					back: { text: '退回来', nextScene: 'end' }
				}
			}
		}
	}
};
